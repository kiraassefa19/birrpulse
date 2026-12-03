/**
 * Lets BirrPulse notice a new bank message the moment it arrives, even when the app is closed. Android's periodic
 * background job can be 15+ minutes late or skipped by battery saving, so on its own, alerts only appeared once the
 * app was opened. This adds:
 *  - the RECEIVE_SMS permission and a receiver for incoming messages (SmsReceiver),
 *  - a headless service (SmsHeadlessService) that runs the JavaScript task "BirrPulseSmsReceived" without opening the
 *    app; index.ts registers that task and it does the same check as the periodic job.
 * Kept as a plugin so it survives `expo prebuild`, which regenerates android/.
 */
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

const TASK = 'BirrPulseSmsReceived';

const RECEIVER_KT = (pkg) => `package ${pkg}

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import com.facebook.react.HeadlessJsTaskService

/** Wakes the app's background task when a text message arrives, so new bank messages are noticed straight away. */
class SmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    try {
      context.startService(Intent(context, SmsHeadlessService::class.java))
      HeadlessJsTaskService.acquireWakeLockNow(context)
    } catch (e: Exception) {
      // Android may refuse a background start (battery saving); the periodic check still runs.
    }
  }
}
`;

const SERVICE_KT = (pkg) => `package ${pkg}

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Runs the JavaScript task that checks for new transactions and sends the alert, without opening the app. */
class SmsHeadlessService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? =
    HeadlessJsTaskConfig("${TASK}", Arguments.createMap(), 60000, true)

  // The task has just saved fresh balances; show them on the home-screen widget.
  override fun onHeadlessJsTaskFinish(taskId: Int) {
    super.onHeadlessJsTaskFinish(taskId)
    WidgetStore.refreshAll(applicationContext)
  }
}
`;

/** Adds the permission, receiver and service to a parsed AndroidManifest, once. */
function applyManifest(manifest) {
  const root = manifest.manifest;
  root['uses-permission'] = root['uses-permission'] ?? [];
  if (!root['uses-permission'].some((p) => p.$['android:name'] === 'android.permission.RECEIVE_SMS')) {
    root['uses-permission'].push({ $: { 'android:name': 'android.permission.RECEIVE_SMS' } });
  }
  const app = root.application[0];
  app.receiver = app.receiver ?? [];
  if (!app.receiver.some((r) => r.$['android:name'] === '.SmsReceiver')) {
    app.receiver.push({
      $: { 'android:name': '.SmsReceiver', 'android:exported': 'true', 'android:permission': 'android.permission.BROADCAST_SMS' },
      'intent-filter': [{ $: { 'android:priority': '999' }, action: [{ $: { 'android:name': 'android.provider.Telephony.SMS_RECEIVED' } }] }],
    });
  }
  app.service = app.service ?? [];
  if (!app.service.some((s) => s.$['android:name'] === '.SmsHeadlessService')) {
    app.service.push({ $: { 'android:name': '.SmsHeadlessService', 'android:exported': 'false' } });
  }
  return manifest;
}

module.exports = (config) => {
  config = withAndroidManifest(config, (c) => {
    c.modResults = applyManifest(c.modResults);
    return c;
  });
  return withDangerousMod(config, [
    'android',
    (c) => {
      const pkg = c.android?.package ?? 'com.birrpulse.app';
      const dir = path.join(c.modRequest.platformProjectRoot, 'app/src/main/java', ...pkg.split('.'));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'SmsReceiver.kt'), RECEIVER_KT(pkg));
      fs.writeFileSync(path.join(dir, 'SmsHeadlessService.kt'), SERVICE_KT(pkg));
      return c;
    },
  ]);
};
module.exports.applyManifest = applyManifest;
module.exports.TASK = TASK;
