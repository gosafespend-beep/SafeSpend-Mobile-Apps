package com.safespend.app

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.facebook.react.ReactApplication

/**
 * What the app adds to its one Android screen. Called from MainActivity by lines
 * that plugins/withSafeSpendAndroid.js puts there on every prebuild.
 */
object ActivityExtras {
  /** Text shared from another app (a bank message) opens "Paste a message", filled in. */
  fun sharedAsLink(intent: Intent): Intent {
    if (intent.action != Intent.ACTION_SEND) return intent
    val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.take(4000) ?: return intent
    return Intent(intent).setAction(Intent.ACTION_VIEW)
      .setDataAndType(Uri.parse("safespend://message?text=" + Uri.encode(text)), null)
  }

  /** Hold the app's icon: add an expense, or scan a receipt. */
  fun addShortcuts(activity: Activity) {
    fun shortcut(id: String, label: Int, icon: Int) = ShortcutInfoCompat.Builder(activity, id)
      .setShortLabel(activity.getString(label))
      .setIcon(IconCompat.createWithResource(activity, icon))
      .setIntent(Intent(Intent.ACTION_VIEW, Uri.parse("safespend://$id"), activity, MainActivity::class.java))
      .build()
    try {
      ShortcutManagerCompat.setDynamicShortcuts(activity, listOf(
        shortcut("add", R.string.shortcut_add, R.drawable.shortcut_add),
        shortcut("scan", R.string.shortcut_scan, R.drawable.shortcut_scan),
      ))
    } catch (_: Exception) {
      // Some launchers refuse; the app does the same from its + button.
    }
  }

  /** The system's back and home buttons must show on the app's own theme. */
  fun matchSystemButtons(activity: Activity) {
    val night = activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
    WindowInsetsControllerCompat(activity.window, activity.window.decorView)
      .isAppearanceLightNavigationBars = night != Configuration.UI_MODE_NIGHT_YES
  }

  private var drawnAt = 0f

  /**
   * Changing the phone's text size while the app is open left the old heights
   * around the new text, cutting it off. Android makes a new screen for that
   * change, and the app starts afresh in it.
   */
  fun redrawForTextSize(activity: Activity) {
    val now = activity.resources.configuration.fontScale
    val before = drawnAt
    drawnAt = now
    if (before == 0f || before == now) return
    activity.window.decorView.post {
      try {
        (activity.application as ReactApplication).reactHost?.reload("text size changed")
      } catch (_: Exception) {
        // It is right again the next time the app is opened.
      }
    }
  }

  /** Leaving the app brings the home screen's number up to date. */
  fun refreshWidget(context: Context) {
    try {
      val manager = AppWidgetManager.getInstance(context) ?: return
      val ids = manager.getAppWidgetIds(ComponentName(context, SafeSpendWidget::class.java))
      ids.forEach { manager.updateAppWidget(it, SafeSpendWidget.buildViews(context)) }
    } catch (_: Exception) {
      // The widget also refreshes itself every half hour.
    }
  }
}
