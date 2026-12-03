import { PermissionsAndroid } from 'react-native';
import SmsAndroid from 'react-native-get-sms-android';
import { SmsReader } from '@/application/ports';
import { senderMatches } from '@/domain/providers';
import { RawSms } from '@/domain/transaction';

/** Used when no explicit sender list is given. All other SMS stay untouched. */
const DEFAULT_SENDERS = ['CBE', '127'];
const POLL_INTERVAL_MS = 15_000;

interface NativeSms {
  _id: number;
  address: string;
  body: string;
  date: number;
}

/**
 * Android SMS adapter. The native module only supports querying the inbox, so
 * `onReceive` polls while the app is in the foreground. A BroadcastReceiver
 * (SMS_RECEIVED) is the follow-up for background capture.
 */
export class AndroidSmsReader implements SmsReader {
  async requestPermission(): Promise<boolean> {
    // Reading the history and being told about new messages are asked together, in one prompt.
    const result = await PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.READ_SMS, PermissionsAndroid.PERMISSIONS.RECEIVE_SMS]);
    return result[PermissionsAndroid.PERMISSIONS.READ_SMS] === PermissionsAndroid.RESULTS.GRANTED;
  }

  /** People who installed before alerts could arrive instantly are asked once more for the receive permission. */
  async ensureReceivePermission(): Promise<boolean> {
    if (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS)) return true;
    return (await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS)) === PermissionsAndroid.RESULTS.GRANTED;
  }

  async hasPermission(): Promise<boolean> {
    return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
  }

  async readSince(since: Date, senders: readonly string[] = DEFAULT_SENDERS, until?: Date): Promise<RawSms[]> {
    // Read the inbox once and match senders tolerantly here; the native filter only supports exact addresses.
    const all = await this.readAll(since, until);
    return all.filter((m) => senderMatches(m.sender, senders));
  }

  async readAll(since: Date, until?: Date): Promise<RawSms[]> {
    const rows = await this.query(since, until);
    return rows.sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());
  }

  onReceive(handler: (sms: RawSms) => void, senders?: readonly string[]): () => void {
    let cursor = new Date();
    const seen = new Set<string>();
    const timer = setInterval(async () => {
      try {
        const batch = await this.readSince(cursor, senders);
        for (const sms of batch) {
          if (seen.has(sms.id)) continue;
          seen.add(sms.id);
          handler(sms);
        }
        if (batch.length) cursor = batch[batch.length - 1]!.receivedAt;
      } catch {
        // transient native failure; retry on next tick
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }

  private query(since: Date, until?: Date): Promise<RawSms[]> {
    const filter = { box: 'inbox', minDate: since.getTime(), ...(until ? { maxDate: until.getTime() } : {}) };
    return new Promise((resolve, reject) => {
      SmsAndroid.list(
        JSON.stringify(filter),
        (err) => reject(new Error(err)),
        (_count, json) => {
          const rows = JSON.parse(json) as NativeSms[];
          resolve(rows.map((r) => ({ id: String(r._id), sender: r.address, body: r.body, receivedAt: new Date(r.date) })));
        },
      );
    });
  }
}
