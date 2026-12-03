/**
 * The home-screen widgets, drawn natively from one small data file the app keeps up to date:
 *  - Balances  every account's balance with a bank logo or coloured initials tile (4x2)
 *  - Total     all balances added up (2x1)
 *  - Today     what is safe to spend today and how the plan is going (4x2)
 *  - Buckets   each budget bucket's progress (4x2)
 *  - Bills     the bills still to pay (4x2)
 * The app writes widget.json (see modules/birr-widget, which also tells the widgets to redraw straight away); the
 * widgets read it. Amounts are masked while "Hide amounts" is on, until the eye is tapped. They also refresh when the
 * phone is unlocked, when a bank message arrives (sms-receiver.js), and every 30 minutes. Kept as a plugin so it
 * survives `expo prebuild`, which regenerates android/.
 */
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');

const ROWS = 4;
const BUCKET_ROWS = 4;
const BILL_ROWS = 3;

const WIDGETS = [
  { cls: 'BalanceWidgetProvider', info: 'balance_widget_info', layout: 'widget_balances', desc: 'Your balance at each bank and wallet', w: 250, h: 110, cw: 4, ch: 2, primary: true },
  { cls: 'TotalWidgetProvider', info: 'total_widget_info', layout: 'widget_total', desc: 'All your balances added up', w: 110, h: 40, cw: 2, ch: 1 },
  { cls: 'TodayWidgetProvider', info: 'today_widget_info', layout: 'widget_today', desc: 'How much is safe to spend today', w: 250, h: 110, cw: 4, ch: 2 },
  { cls: 'BucketsWidgetProvider', info: 'buckets_widget_info', layout: 'widget_buckets', desc: 'Your budget buckets and how much of each is used', w: 250, h: 110, cw: 4, ch: 2 },
  { cls: 'BillsWidgetProvider', info: 'bills_widget_info', layout: 'widget_bills', desc: 'Bills you still have to pay', w: 250, h: 110, cw: 4, ch: 2 },
];

/* ---------- resources ---------- */

const BACKGROUND_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="#FF141B2F" />
  <stroke android:width="1dp" android:color="#FF2A3558" />
  <corners android:radius="22dp" />
</shape>
`;

const TILE_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="oval">
  <solid android:color="#FFFFFFFF" />
</shape>
`;

const infoXml = (w) => `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="${w.w}dp"
  android:minHeight="${w.h}dp"
  android:targetCellWidth="${w.cw}"
  android:targetCellHeight="${w.ch}"
  android:updatePeriodMillis="1800000"
  android:initialLayout="@layout/${w.layout}"
  android:resizeMode="horizontal|vertical"
  android:widgetCategory="home_screen"
  android:description="@string/${w.info}_description" />
`;

const stringsXml = () => `<?xml version="1.0" encoding="utf-8"?>
<resources>
${WIDGETS.map((w) => `  <string name="${w.info}_description">${w.desc}</string>`).join('\n')}
</resources>
`;

const ROOT_OPEN = `<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@+id/widget_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:background="@drawable/widget_background"
  android:orientation="vertical"
  android:padding="14dp">`;

const text = (id, extra) => `<TextView android:id="@+id/${id}" android:layout_width="wrap_content" android:layout_height="wrap_content" ${extra} />`;
const MUTED = 'android:textColor="#FF9AA4C2"';
const LIGHT = 'android:textColor="#FFF2F5FF"';
const GREEN = 'android:textColor="#FF4ADE80"';

const bar = (id, tint, extra = '') => `<ProgressBar android:id="@+id/${id}" style="?android:attr/progressBarStyleHorizontal" android:layout_width="match_parent" android:layout_height="6dp" android:max="100" android:progressTint="${tint}" android:progressBackgroundTint="#FF2A3558" ${extra} />`;

const headerRow = (titleId, title, eyeId) => `
  <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:gravity="center_vertical" android:orientation="horizontal">
    <TextView android:id="@+id/${titleId}" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:text="${title}" ${MUTED} android:textSize="12sp" />
    ${text(eyeId, `android:padding="6dp" ${GREEN} android:textSize="12sp" android:textStyle="bold"`)}
  </LinearLayout>`;

const balanceRow = (n) => `
  <LinearLayout android:id="@+id/row${n}" android:layout_width="match_parent" android:layout_height="wrap_content" android:layout_marginTop="8dp" android:gravity="center_vertical" android:orientation="horizontal" android:visibility="gone">
    <FrameLayout android:layout_width="30dp" android:layout_height="30dp">
      <ImageView android:id="@+id/tile${n}" android:layout_width="match_parent" android:layout_height="match_parent" android:src="@drawable/widget_tile" />
      <TextView android:id="@+id/init${n}" android:layout_width="match_parent" android:layout_height="match_parent" android:gravity="center" android:textColor="#FFFFFFFF" android:textSize="11sp" android:textStyle="bold" />
    </FrameLayout>
    <TextView android:id="@+id/name${n}" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:layout_marginStart="10dp" android:ellipsize="end" android:maxLines="1" ${LIGHT} android:textSize="14sp" />
    <TextView android:id="@+id/bal${n}" android:layout_width="wrap_content" android:layout_height="wrap_content" android:layout_marginStart="8dp" android:maxLines="1" ${LIGHT} android:textSize="14sp" android:textStyle="bold" />
  </LinearLayout>`;

const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

const BALANCES_LAYOUT = `<?xml version="1.0" encoding="utf-8"?>
${ROOT_OPEN}
  <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:gravity="center_vertical" android:orientation="horizontal">
    <LinearLayout android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:orientation="vertical">
      ${text('widget_title', `android:text="All accounts" ${MUTED} android:textSize="12sp"`)}
      ${text('widget_total', `android:maxLines="1" ${LIGHT} android:textSize="22sp" android:textStyle="bold"`)}
    </LinearLayout>
    ${text('widget_eye', `android:paddingStart="10dp" android:paddingTop="6dp" android:paddingEnd="6dp" android:paddingBottom="6dp" ${GREEN} android:textSize="12sp" android:textStyle="bold"`)}
    ${text('widget_refresh', `android:padding="6dp" android:text="Refresh" ${MUTED} android:textSize="12sp"`)}
  </LinearLayout>${range(ROWS).map(balanceRow).join('')}
  ${text('widget_more', `android:layout_marginTop="6dp" ${MUTED} android:textSize="12sp" android:visibility="gone"`)}
  ${text('widget_updated', `android:layout_marginTop="6dp" ${MUTED} android:textSize="11sp"`)}
</LinearLayout>
`;

const TOTAL_LAYOUT = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:id="@+id/widget_root"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:background="@drawable/widget_background"
  android:gravity="center_vertical"
  android:orientation="horizontal"
  android:padding="12dp">
  <LinearLayout android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:orientation="vertical">
    ${text('total_label', `android:text="Total balance" ${MUTED} android:textSize="11sp"`)}
    ${text('total_amount', `android:maxLines="1" ${LIGHT} android:textSize="20sp" android:textStyle="bold"`)}
  </LinearLayout>
  ${text('total_eye', `android:padding="6dp" ${GREEN} android:textSize="12sp" android:textStyle="bold"`)}
</LinearLayout>
`;

const TODAY_LAYOUT = `<?xml version="1.0" encoding="utf-8"?>
${ROOT_OPEN}${headerRow('today_title', 'Safe to spend today', 'today_eye')}
  ${text('today_amount', `android:layout_marginTop="2dp" android:maxLines="1" ${LIGHT} android:textSize="30sp" android:textStyle="bold"`)}
  <FrameLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:layout_marginTop="10dp">
    ${bar('today_bar_ok', '#FF4ADE80')}
    ${bar('today_bar_over', '#FFF87171', 'android:visibility="gone"')}
  </FrameLayout>
  ${text('today_allowance', `android:layout_marginTop="8dp" ${LIGHT} android:textSize="13sp"`)}
  ${text('today_caption', `android:layout_marginTop="2dp" ${MUTED} android:textSize="12sp"`)}
</LinearLayout>
`;

const bucketRow = (n) => `
  <LinearLayout android:id="@+id/brow${n}" android:layout_width="match_parent" android:layout_height="wrap_content" android:layout_marginTop="8dp" android:orientation="vertical" android:visibility="gone">
    <LinearLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:orientation="horizontal">
      <TextView android:id="@+id/bname${n}" android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:ellipsize="end" android:maxLines="1" ${LIGHT} android:textSize="13sp" />
      <TextView android:id="@+id/bval${n}" android:layout_width="wrap_content" android:layout_height="wrap_content" android:maxLines="1" ${MUTED} android:textSize="12sp" />
    </LinearLayout>
    <FrameLayout android:layout_width="match_parent" android:layout_height="wrap_content" android:layout_marginTop="4dp">
      ${bar(`bok${n}`, '#FF4ADE80')}
      ${bar(`bover${n}`, '#FFF87171', 'android:visibility="gone"')}
    </FrameLayout>
  </LinearLayout>`;

const BUCKETS_LAYOUT = `<?xml version="1.0" encoding="utf-8"?>
${ROOT_OPEN}${headerRow('buckets_title', 'Budget buckets', 'buckets_eye')}${range(BUCKET_ROWS).map(bucketRow).join('')}
  ${text('buckets_empty', `android:layout_marginTop="8dp" ${MUTED} android:textSize="13sp" android:visibility="gone"`)}
</LinearLayout>
`;

const billRow = (n) => `
  <LinearLayout android:id="@+id/lrow${n}" android:layout_width="match_parent" android:layout_height="wrap_content" android:layout_marginTop="8dp" android:gravity="center_vertical" android:orientation="horizontal" android:visibility="gone">
    <LinearLayout android:layout_width="0dp" android:layout_height="wrap_content" android:layout_weight="1" android:orientation="vertical">
      <TextView android:id="@+id/lname${n}" android:layout_width="wrap_content" android:layout_height="wrap_content" android:ellipsize="end" android:maxLines="1" ${LIGHT} android:textSize="14sp" />
      <TextView android:id="@+id/ldue${n}" android:layout_width="wrap_content" android:layout_height="wrap_content" android:ellipsize="end" android:maxLines="1" ${MUTED} android:textSize="12sp" />
    </LinearLayout>
    <TextView android:id="@+id/lamt${n}" android:layout_width="wrap_content" android:layout_height="wrap_content" android:layout_marginStart="8dp" android:maxLines="1" ${LIGHT} android:textSize="14sp" android:textStyle="bold" />
  </LinearLayout>`;

const BILLS_LAYOUT = `<?xml version="1.0" encoding="utf-8"?>
${ROOT_OPEN}${headerRow('bills_title', 'Bills to pay', 'bills_eye')}${range(BILL_ROWS).map(billRow).join('')}
  ${text('bills_empty', `android:layout_marginTop="8dp" ${MUTED} android:textSize="13sp" android:visibility="gone"`)}
</LinearLayout>
`;

const LAYOUTS = { widget_balances: BALANCES_LAYOUT, widget_total: TOTAL_LAYOUT, widget_today: TODAY_LAYOUT, widget_buckets: BUCKETS_LAYOUT, widget_bills: BILLS_LAYOUT };

/* ---------- Kotlin ---------- */

const STORE_KT = (pkg) => `package ${pkg}

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import org.json.JSONObject
import java.io.File

/** What every widget shares: reading the data the app wrote, hiding amounts, tapping, and redrawing all widgets. */
object WidgetStore {
  private const val PREFS = "birrpulse_widget"
  private const val KEY_REVEAL = "reveal"
  const val MASK = "••••"
  private const val TILE_SIZE = 96

  fun action(context: Context, name: String): String = context.packageName + "." + name

  fun read(context: Context): JSONObject? {
    return try {
      val file = File(context.filesDir, "widget.json")
      if (file.exists()) JSONObject(file.readText()) else null
    } catch (e: Exception) {
      null
    }
  }

  /** Amounts are hidden when the app's "Hide amounts" is on, until the eye is tapped. */
  fun masked(context: Context, data: JSONObject?): Boolean {
    if (data == null || !data.optBoolean("hidden", false)) return false
    return !context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_REVEAL, false)
  }

  fun eyeLabel(data: JSONObject?, masked: Boolean): String =
    if (data == null || !data.optBoolean("hidden", false)) "" else if (masked) "Show" else "Hide"

  fun mask(masked: Boolean, value: String): String = if (masked) MASK else value

  fun toggleReveal(context: Context) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    prefs.edit().putBoolean(KEY_REVEAL, !prefs.getBoolean(KEY_REVEAL, false)).apply()
  }

  fun openApp(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    return PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun broadcast(context: Context, receiver: Class<*>, name: String, request: Int): PendingIntent {
    val intent = Intent(context, receiver).setAction(action(context, name))
    return PendingIntent.getBroadcast(context, request, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun providers(): List<BaseWidgetProvider> = listOf(
    BalanceWidgetProvider(),
    TotalWidgetProvider(),
    TodayWidgetProvider(),
    BucketsWidgetProvider(),
    BillsWidgetProvider(),
  )

  /** Redraws every BirrPulse widget that is on a home screen. */
  fun refreshAll(context: Context) {
    val manager = AppWidgetManager.getInstance(context)
    for (provider in providers()) {
      val ids = manager.getAppWidgetIds(ComponentName(context, provider.javaClass))
      if (ids.isNotEmpty()) manager.updateAppWidget(ids, provider.build(context))
    }
  }

  /** A picture the user chose, from the app's private folder, as a small round bitmap. */
  fun userPicture(context: Context, name: String): Bitmap? {
    return try {
      if (name.contains("/") || name.contains("..")) return null
      val file = File(context.filesDir, name)
      if (!file.exists()) return null
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(file.path, bounds)
      val source = BitmapFactory.decodeFile(file.path, BitmapFactory.Options().apply { inSampleSize = sampleFor(bounds) }) ?: return null
      circleCrop(source)
    } catch (e: Exception) {
      null
    }
  }

  /** The logo that ships with the app for a bank (bank_<key> in the app's resources), as a small round bitmap. */
  fun shippedLogo(context: Context, key: String): Bitmap? {
    return try {
      if (!key.matches(Regex("[A-Za-z0-9_]+"))) return null
      val resId = context.resources.getIdentifier("bank_" + key.lowercase(), "drawable", context.packageName)
      if (resId == 0) return null
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeResource(context.resources, resId, bounds)
      val source = BitmapFactory.decodeResource(context.resources, resId, BitmapFactory.Options().apply { inSampleSize = sampleFor(bounds) }) ?: return null
      circleCrop(source)
    } catch (e: Exception) {
      null
    }
  }

  /** Decode at reduced size: a widget has a tight memory budget. */
  private fun sampleFor(bounds: BitmapFactory.Options): Int {
    var sample = 1
    while (bounds.outWidth / (sample * 2) >= TILE_SIZE && bounds.outHeight / (sample * 2) >= TILE_SIZE) sample *= 2
    return sample
  }

  private fun circleCrop(source: Bitmap): Bitmap {
    val side = minOf(source.width, source.height)
    val square = Bitmap.createBitmap(source, (source.width - side) / 2, (source.height - side) / 2, side, side)
    val out = Bitmap.createBitmap(TILE_SIZE, TILE_SIZE, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(out)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    canvas.drawCircle(TILE_SIZE / 2f, TILE_SIZE / 2f, TILE_SIZE / 2f, paint)
    paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
    canvas.drawBitmap(square, null, Rect(0, 0, TILE_SIZE, TILE_SIZE), paint)
    return out
  }
}
`;

const BASE_KT = (pkg) => `package ${pkg}

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

/** The part every BirrPulse widget has in common: draw from the shared data, and react to taps and refreshes. */
abstract class BaseWidgetProvider : AppWidgetProvider() {

  abstract fun build(context: Context): RemoteViews

  override fun onUpdate(context: Context, manager: AppWidgetManager, appWidgetIds: IntArray) {
    manager.updateAppWidget(appWidgetIds, build(context))
  }

  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      WidgetStore.action(context, "WIDGET_TOGGLE") -> {
        WidgetStore.toggleReveal(context)
        WidgetStore.refreshAll(context)
      }
      WidgetStore.action(context, "WIDGET_REFRESH"), Intent.ACTION_USER_PRESENT -> WidgetStore.refreshAll(context)
      else -> super.onReceive(context, intent)
    }
  }
}
`;

const V = 'android.view.View';

const BALANCE_KT = (pkg) => `package ${pkg}

import android.content.Context
import android.graphics.Color
import android.text.format.DateUtils
import android.widget.RemoteViews

/** Every account's balance with its bank logo, your own picture, or a coloured initials tile. */
class BalanceWidgetProvider : BaseWidgetProvider() {

  private val rows = arrayOf(
    intArrayOf(R.id.row1, R.id.tile1, R.id.init1, R.id.name1, R.id.bal1),
    intArrayOf(R.id.row2, R.id.tile2, R.id.init2, R.id.name2, R.id.bal2),
    intArrayOf(R.id.row3, R.id.tile3, R.id.init3, R.id.name3, R.id.bal3),
    intArrayOf(R.id.row4, R.id.tile4, R.id.init4, R.id.name4, R.id.bal4),
  )

  override fun build(context: Context): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_balances)
    WidgetStore.openApp(context)?.let { views.setOnClickPendingIntent(R.id.widget_root, it) }
    views.setOnClickPendingIntent(R.id.widget_refresh, WidgetStore.broadcast(context, javaClass, "WIDGET_REFRESH", 1))
    views.setOnClickPendingIntent(R.id.widget_eye, WidgetStore.broadcast(context, javaClass, "WIDGET_TOGGLE", 2))

    val data = WidgetStore.read(context)
    if (data == null) {
      views.setTextViewText(R.id.widget_total, "BirrPulse")
      views.setTextViewText(R.id.widget_updated, "Open the app once to show your balances")
      views.setTextViewText(R.id.widget_eye, "")
      for (r in rows) views.setViewVisibility(r[0], ${V}.GONE)
      views.setViewVisibility(R.id.widget_more, ${V}.GONE)
      return views
    }

    val masked = WidgetStore.masked(context, data)
    views.setTextViewText(R.id.widget_title, data.optString("title", "All accounts"))
    views.setTextViewText(R.id.widget_total, WidgetStore.mask(masked, data.optString("total", "")))
    views.setTextViewText(R.id.widget_eye, WidgetStore.eyeLabel(data, masked))

    val banks = data.optJSONArray("banks")
    for (i in rows.indices) {
      val r = rows[i]
      val bank = banks?.optJSONObject(i)
      if (bank == null) {
        views.setViewVisibility(r[0], ${V}.GONE)
        continue
      }
      views.setViewVisibility(r[0], ${V}.VISIBLE)
      val color = try { Color.parseColor(bank.optString("color", "#2563EB")) } catch (e: IllegalArgumentException) { Color.parseColor("#2563EB") }
      // The user's own picture wins; then the logo that ships with the app; otherwise the coloured initials tile.
      val picture = bank.optString("image", "").let { if (it.isEmpty()) null else WidgetStore.userPicture(context, it) }
        ?: bank.optString("logoKey", "").let { if (it.isEmpty()) null else WidgetStore.shippedLogo(context, it) }
      if (picture != null) {
        views.setImageViewBitmap(r[1], picture)
        views.setInt(r[1], "setColorFilter", Color.TRANSPARENT)
        views.setTextViewText(r[2], "")
      } else {
        views.setImageViewResource(r[1], R.drawable.widget_tile)
        views.setInt(r[1], "setColorFilter", color)
        views.setTextViewText(r[2], bank.optString("initials", ""))
      }
      views.setTextViewText(r[3], bank.optString("name", ""))
      val stale = if (bank.optBoolean("stale", false)) " ·" else ""
      views.setTextViewText(r[4], WidgetStore.mask(masked, bank.optString("balance", "") + stale))
    }

    val more = data.optInt("more", 0)
    val empty = (banks?.length() ?: 0) == 0
    views.setViewVisibility(R.id.widget_more, if (more > 0 || empty) ${V}.VISIBLE else ${V}.GONE)
    views.setTextViewText(R.id.widget_more, if (empty) "No banks to show. Choose them in Banks & wallets." else "+ " + more + " more")

    val updatedAt = data.optLong("updatedAt", 0L)
    views.setTextViewText(
      R.id.widget_updated,
      if (updatedAt > 0) "Updated " + DateUtils.getRelativeTimeSpanString(updatedAt, System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS) else "",
    )
    return views
  }
}
`;

const TOTAL_KT = (pkg) => `package ${pkg}

import android.content.Context
import android.widget.RemoteViews

/** All your balances added up, small enough for a corner of the home screen. */
class TotalWidgetProvider : BaseWidgetProvider() {
  override fun build(context: Context): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_total)
    WidgetStore.openApp(context)?.let { views.setOnClickPendingIntent(R.id.widget_root, it) }
    views.setOnClickPendingIntent(R.id.total_eye, WidgetStore.broadcast(context, javaClass, "WIDGET_TOGGLE", 2))
    val data = WidgetStore.read(context)
    val masked = WidgetStore.masked(context, data)
    views.setTextViewText(R.id.total_label, data?.optString("title", "Total balance")?.let { if (it == "All accounts") "Total balance" else it } ?: "Total balance")
    views.setTextViewText(R.id.total_amount, if (data == null) "Open BirrPulse" else WidgetStore.mask(masked, data.optString("total", "")))
    views.setTextViewText(R.id.total_eye, WidgetStore.eyeLabel(data, masked))
    return views
  }
}
`;

const TODAY_KT = (pkg) => `package ${pkg}

import android.content.Context
import android.graphics.Color
import android.widget.RemoteViews

/** What is safe to spend today, with how much of the plan is used. */
class TodayWidgetProvider : BaseWidgetProvider() {
  override fun build(context: Context): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_today)
    WidgetStore.openApp(context)?.let { views.setOnClickPendingIntent(R.id.widget_root, it) }
    views.setOnClickPendingIntent(R.id.today_eye, WidgetStore.broadcast(context, javaClass, "WIDGET_TOGGLE", 2))

    val data = WidgetStore.read(context)
    val today = data?.optJSONObject("today")
    val masked = WidgetStore.masked(context, data)
    views.setTextViewText(R.id.today_eye, WidgetStore.eyeLabel(data, masked))
    if (today == null) {
      views.setTextViewText(R.id.today_amount, "—")
      views.setTextViewText(R.id.today_allowance, if (data == null) "Open the app once to set this up" else "Add your salary to see your daily plan")
      views.setTextViewText(R.id.today_caption, "")
      views.setViewVisibility(R.id.today_bar_ok, ${V}.GONE)
      views.setViewVisibility(R.id.today_bar_over, ${V}.GONE)
      return views
    }

    val over = today.optBoolean("over", false)
    views.setTextViewText(R.id.today_amount, WidgetStore.mask(masked, today.optString("safe", "")))
    views.setTextColor(R.id.today_amount, if (over) Color.parseColor("#F87171") else Color.parseColor("#F2F5FF"))
    views.setTextViewText(R.id.today_allowance, if (masked) "Daily allowance " + WidgetStore.MASK else today.optString("allowance", ""))
    views.setTextViewText(R.id.today_caption, today.optString("caption", ""))
    val pct = today.optInt("usedPct", 0)
    views.setViewVisibility(R.id.today_bar_ok, if (over) ${V}.GONE else ${V}.VISIBLE)
    views.setViewVisibility(R.id.today_bar_over, if (over) ${V}.VISIBLE else ${V}.GONE)
    views.setProgressBar(R.id.today_bar_ok, 100, pct, false)
    views.setProgressBar(R.id.today_bar_over, 100, pct, false)
    return views
  }
}
`;

const BUCKETS_KT = (pkg) => `package ${pkg}

import android.content.Context
import android.widget.RemoteViews

/** Each budget bucket and how much of its limit is used. */
class BucketsWidgetProvider : BaseWidgetProvider() {

  private val rows = arrayOf(
    intArrayOf(R.id.brow1, R.id.bname1, R.id.bval1, R.id.bok1, R.id.bover1),
    intArrayOf(R.id.brow2, R.id.bname2, R.id.bval2, R.id.bok2, R.id.bover2),
    intArrayOf(R.id.brow3, R.id.bname3, R.id.bval3, R.id.bok3, R.id.bover3),
    intArrayOf(R.id.brow4, R.id.bname4, R.id.bval4, R.id.bok4, R.id.bover4),
  )

  override fun build(context: Context): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_buckets)
    WidgetStore.openApp(context)?.let { views.setOnClickPendingIntent(R.id.widget_root, it) }
    views.setOnClickPendingIntent(R.id.buckets_eye, WidgetStore.broadcast(context, javaClass, "WIDGET_TOGGLE", 2))

    val data = WidgetStore.read(context)
    val buckets = data?.optJSONArray("buckets")
    val masked = WidgetStore.masked(context, data)
    views.setTextViewText(R.id.buckets_eye, WidgetStore.eyeLabel(data, masked))
    for (i in rows.indices) {
      val r = rows[i]
      val bucket = buckets?.optJSONObject(i)
      if (bucket == null) {
        views.setViewVisibility(r[0], ${V}.GONE)
        continue
      }
      views.setViewVisibility(r[0], ${V}.VISIBLE)
      val over = bucket.optBoolean("over", false)
      val pct = bucket.optInt("pct", 0)
      views.setTextViewText(r[1], bucket.optString("label", ""))
      views.setTextViewText(r[2], if (masked) WidgetStore.MASK else bucket.optString("spent", "") + " / " + bucket.optString("limit", ""))
      views.setViewVisibility(r[3], if (over) ${V}.GONE else ${V}.VISIBLE)
      views.setViewVisibility(r[4], if (over) ${V}.VISIBLE else ${V}.GONE)
      views.setProgressBar(r[3], 100, pct, false)
      views.setProgressBar(r[4], 100, pct, false)
    }
    val empty = (buckets?.length() ?: 0) == 0
    views.setViewVisibility(R.id.buckets_empty, if (empty) ${V}.VISIBLE else ${V}.GONE)
    views.setTextViewText(R.id.buckets_empty, if (data == null) "Open the app once to set this up" else "Buckets appear once your income is known")
    return views
  }
}
`;

const BILLS_KT = (pkg) => `package ${pkg}

import android.content.Context
import android.graphics.Color
import android.widget.RemoteViews

/** The bills still to pay, most urgent first. */
class BillsWidgetProvider : BaseWidgetProvider() {

  private val rows = arrayOf(
    intArrayOf(R.id.lrow1, R.id.lname1, R.id.ldue1, R.id.lamt1),
    intArrayOf(R.id.lrow2, R.id.lname2, R.id.ldue2, R.id.lamt2),
    intArrayOf(R.id.lrow3, R.id.lname3, R.id.ldue3, R.id.lamt3),
  )

  override fun build(context: Context): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_bills)
    WidgetStore.openApp(context)?.let { views.setOnClickPendingIntent(R.id.widget_root, it) }
    views.setOnClickPendingIntent(R.id.bills_eye, WidgetStore.broadcast(context, javaClass, "WIDGET_TOGGLE", 2))

    val data = WidgetStore.read(context)
    val bills = data?.optJSONArray("bills")
    val masked = WidgetStore.masked(context, data)
    views.setTextViewText(R.id.bills_eye, WidgetStore.eyeLabel(data, masked))
    for (i in rows.indices) {
      val r = rows[i]
      val bill = bills?.optJSONObject(i)
      if (bill == null) {
        views.setViewVisibility(r[0], ${V}.GONE)
        continue
      }
      views.setViewVisibility(r[0], ${V}.VISIBLE)
      views.setTextViewText(r[1], bill.optString("name", ""))
      views.setTextViewText(r[2], bill.optString("due", ""))
      views.setTextColor(r[2], when (bill.optString("state", "")) {
        "OVERDUE" -> Color.parseColor("#F87171")
        "DUE" -> Color.parseColor("#FBBF24")
        else -> Color.parseColor("#9AA4C2")
      })
      views.setTextViewText(r[3], WidgetStore.mask(masked, bill.optString("amount", "")))
    }
    val empty = (bills?.length() ?: 0) == 0
    views.setViewVisibility(R.id.bills_empty, if (empty) ${V}.VISIBLE else ${V}.GONE)
    views.setTextViewText(R.id.bills_empty, if (data == null) "Open the app once to set this up" else "Nothing to pay right now")
    return views
  }
}
`;

const KOTLIN = (pkg) => ({
  WidgetStore: STORE_KT(pkg),
  BaseWidgetProvider: BASE_KT(pkg),
  BalanceWidgetProvider: BALANCE_KT(pkg),
  TotalWidgetProvider: TOTAL_KT(pkg),
  TodayWidgetProvider: TODAY_KT(pkg),
  BucketsWidgetProvider: BUCKETS_KT(pkg),
  BillsWidgetProvider: BILLS_KT(pkg),
});

/* ---------- plugin ---------- */

/** Adds every widget receiver to a parsed AndroidManifest, once. Only the first also listens for unlock and the app's refresh message. */
function applyManifest(manifest, pkg = 'com.birrpulse.app') {
  const app = manifest.manifest.application[0];
  app.receiver = app.receiver ?? [];
  for (const w of WIDGETS) {
    if (app.receiver.some((r) => r.$['android:name'] === `.${w.cls}`)) continue;
    const filters = [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }];
    if (w.primary) {
      filters.push({ action: [{ $: { 'android:name': 'android.intent.action.USER_PRESENT' } }] });
      filters.push({ action: [{ $: { 'android:name': `${pkg}.WIDGET_REFRESH` } }] });
    }
    app.receiver.push({
      $: { 'android:name': `.${w.cls}`, 'android:exported': 'false' },
      'intent-filter': filters,
      'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': `@xml/${w.info}` } }],
    });
  }
  return manifest;
}

module.exports = (config) => {
  config = withAndroidManifest(config, (c) => {
    c.modResults = applyManifest(c.modResults, c.android?.package ?? 'com.birrpulse.app');
    return c;
  });
  return withDangerousMod(config, [
    'android',
    (c) => {
      const pkg = c.android?.package ?? 'com.birrpulse.app';
      const main = path.join(c.modRequest.platformProjectRoot, 'app/src/main');
      const write = (rel, content) => {
        const file = path.join(main, rel);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, content);
      };
      // Bank logos that ship with the app (assets/banks/<ID>.png) become drawables the widgets can load by name.
      const logos = path.join(c.modRequest.projectRoot, 'assets/banks');
      if (fs.existsSync(logos)) {
        for (const file of fs.readdirSync(logos)) {
          const id = /^([A-Z0-9_]+)\.png$/.exec(file)?.[1];
          if (!id) continue;
          fs.mkdirSync(path.join(main, 'res/drawable-nodpi'), { recursive: true });
          fs.copyFileSync(path.join(logos, file), path.join(main, `res/drawable-nodpi/bank_${id.toLowerCase()}.png`));
        }
      }
      write('res/drawable/widget_background.xml', BACKGROUND_XML);
      write('res/drawable/widget_tile.xml', TILE_XML);
      for (const [name, xml] of Object.entries(LAYOUTS)) write(`res/layout/${name}.xml`, xml);
      for (const w of WIDGETS) write(`res/xml/${w.info}.xml`, infoXml(w));
      write('res/values/widget_strings.xml', stringsXml());
      for (const [name, kt] of Object.entries(KOTLIN(pkg))) write(`java/${pkg.split('.').join('/')}/${name}.kt`, kt);
      return c;
    },
  ]);
};
module.exports.applyManifest = applyManifest;
module.exports.WIDGETS = WIDGETS;
module.exports.LAYOUTS = LAYOUTS;
module.exports.KOTLIN = KOTLIN;
module.exports.infoXml = infoXml;
module.exports.ROWS = ROWS;
module.exports.BUCKET_ROWS = BUCKET_ROWS;
module.exports.BILL_ROWS = BILL_ROWS;
