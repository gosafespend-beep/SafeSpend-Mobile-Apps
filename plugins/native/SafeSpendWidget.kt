package com.safespend.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import android.graphics.Color
import android.net.Uri
import android.widget.RemoteViews
import org.json.JSONObject

/**
 * Safe-to-Spend home-screen widget.
 *
 * Data flow: the JS dashboard hook writes a pre-formatted snapshot to
 * AsyncStorage under the key "widget:safeToSpend"; AsyncStorage (v1.x) is a
 * SQLite database named "RKStorage" (table catalystLocalStorage), which this
 * provider reads directly — no custom native bridge module needed. Everything
 * is wrapped defensively: if the row is missing or unreadable the widget shows
 * a friendly placeholder instead of crashing the launcher.
 */
class SafeSpendWidget : AppWidgetProvider() {

  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
    for (id in appWidgetIds) {
      appWidgetManager.updateAppWidget(id, buildViews(context))
    }
  }

  companion object {
    private const val STORAGE_DB = "RKStorage"
    private const val STORAGE_KEY = "widget:safeToSpend"

    fun buildViews(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.widget_safespend)

      var amount = context.getString(R.string.widget_placeholder)
      var status = context.getString(R.string.widget_hint)
      var color = Color.parseColor("#1DB584") // brand emerald

      try {
        val dbFile = context.getDatabasePath(STORAGE_DB)
        if (dbFile.exists()) {
          val db = SQLiteDatabase.openDatabase(dbFile.absolutePath, null, SQLiteDatabase.OPEN_READONLY)
          db.use { database ->
            val cursor = database.rawQuery(
              "SELECT value FROM catalystLocalStorage WHERE key = ?",
              arrayOf(STORAGE_KEY)
            )
            cursor.use { c ->
              if (c.moveToFirst()) {
                val json = JSONObject(c.getString(0))
                amount = json.optString("formatted", amount)
                status = json.optString("message", status)
                color = when (json.optString("status", "safe")) {
                  "danger" -> Color.parseColor("#DD3C57")  // expense rose
                  "caution" -> Color.parseColor("#F59E0B") // warning amber
                  else -> Color.parseColor("#1DB584")
                }
              }
            }
          }
        }
      } catch (_: Exception) {
        // Fall through to the placeholder — never crash the launcher.
      }

      views.setTextViewText(R.id.widget_amount, amount)
      views.setTextColor(R.id.widget_amount, color)
      views.setTextViewText(R.id.widget_status, status)

      // Tap anywhere → open the app (plain deep link; JS treats unknown
      // actions as a normal open).
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse("safespend://home")).apply {
        setPackage(context.packageName)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      val pending = PendingIntent.getActivity(
        context, 0, intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      views.setOnClickPendingIntent(R.id.widget_root, pending)

      return views
    }
  }
}
