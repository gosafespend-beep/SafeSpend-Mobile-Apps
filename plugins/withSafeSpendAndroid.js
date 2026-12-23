/**
 * Everything SafeSpend adds to the generated Android project, so `expo prebuild`
 * (with or without --clean) always produces the whole app:
 *
 *  - the home-screen widget
 *  - long-press shortcuts, and "Share → SafeSpend" for bank messages
 *  - system dialogs and the calendar in the app's colours, following its theme
 *
 * The native files themselves are in plugins/native.
 */
const fs = require('fs');
const path = require('path');
const {
  AndroidConfig, withAndroidColors, withAndroidColorsNight, withAndroidManifest, withAndroidStyles,
  withDangerousMod, withMainActivity, withStringsXml,
} = require('@expo/config-plugins');
const { mergeContents } = require('@expo/config-plugins/build/utils/generateCode');

const STRINGS = {
  widget_label: 'Safe to Spend',
  widget_description: 'Your safe-to-spend number, always on your home screen.',
  widget_kicker: 'Safe to Spend',
  widget_placeholder: 'Open SafeSpend',
  widget_hint: 'Tap to see what’s safe to spend',
  shortcut_add: 'Add expense',
  shortcut_scan: 'Scan receipt',
};

// The same values as src/theme/tokens.js.
const COLORS = {
  dialog_surface: { light: '#FFFFFF', dark: '#1D232F' },
  dialog_text: { light: '#141A29', dark: '#F9FAFB' },
  dialog_muted: { light: '#4A586D', dark: '#9DABBE' },
  dialog_accent: { light: '#0A7561', dark: '#1ABD9A' },
  dialog_on_accent: { light: '#FFFFFF', dark: '#0B111E' },
};

const DIALOG = {
  'android:windowBackground': '@drawable/dialog_bg',
  'android:textColorPrimary': '@color/dialog_text',
  'android:textColorSecondary': '@color/dialog_muted',
  colorAccent: '@color/dialog_accent',
};
const BUTTON = { 'android:textAllCaps': 'false', 'android:textColor': '@color/dialog_accent', 'android:textSize': '15sp', 'android:letterSpacing': '0' };
const STYLES = [
  ['SafeSpendDialogButton', 'Widget.AppCompat.Button.ButtonBar.AlertDialog', BUTTON],
  ['SafeSpendCalendarHeader', 'android:TextAppearance.Material', { 'android:textColor': '@color/calendar_header' }],
  ['SafeSpendCalendar', 'android:Widget.Material.DatePicker', {
    'android:headerBackground': '@android:color/transparent',
    'android:headerMonthTextAppearance': '@style/SafeSpendCalendarHeader',
  }],
  ['SafeSpendDialog', 'Theme.AppCompat.DayNight.Dialog.Alert', {
    ...DIALOG,
    buttonBarPositiveButtonStyle: '@style/SafeSpendDialogButton',
    buttonBarNegativeButtonStyle: '@style/SafeSpendDialogButton',
    buttonBarNeutralButtonStyle: '@style/SafeSpendDialogButton',
  }],
  ['SafeSpendDateDialog', 'Theme.AppCompat.DayNight.Dialog.Alert', {
    ...DIALOG,
    'android:datePickerStyle': '@style/SafeSpendCalendar',
    'android:textColorPrimaryInverse': '@color/dialog_on_accent', // the chosen day
    'android:buttonBarPositiveButtonStyle': '@style/SafeSpendDialogButton',
    'android:buttonBarNegativeButtonStyle': '@style/SafeSpendDialogButton',
    'android:buttonBarNeutralButtonStyle': '@style/SafeSpendDialogButton',
  }],
];

function setColors(mod, which) {
  return (config) => mod(config, (cfg) => {
    Object.entries(COLORS).forEach(([name, v]) => { cfg.modResults = AndroidConfig.Colors.assignColorValue(cfg.modResults, { name, value: v[which] }); });
    return cfg;
  });
}

function withLook(config) {
  config = setColors(withAndroidColors, 'light')(config);
  config = setColors(withAndroidColorsNight, 'dark')(config);
  return withAndroidStyles(config, (cfg) => {
    const add = (parent, name, value) => { cfg.modResults = AndroidConfig.Styles.assignStylesValue(cfg.modResults, { add: true, parent, name, value }); };
    STYLES.forEach(([name, parent, items]) => Object.entries(items).forEach(([k, v]) => add({ name, parent }, k, v)));
    const app = AndroidConfig.Styles.getAppThemeGroup();
    add(app, 'alertDialogTheme', '@style/SafeSpendDialog');
    add(app, 'android:alertDialogTheme', '@style/SafeSpendDialog');
    add(app, 'android:datePickerDialogTheme', '@style/SafeSpendDateDialog');
    return cfg;
  });
}

function withFiles(config) {
  return withDangerousMod(config, ['android', (cfg) => {
    const from = path.join(__dirname, 'native');
    const main = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main');
    const code = path.join(main, 'java', ...AndroidConfig.Package.getPackage(cfg).split('.'));
    fs.mkdirSync(code, { recursive: true });
    fs.readdirSync(from).filter((f) => f.endsWith('.kt')).forEach((f) => fs.copyFileSync(path.join(from, f), path.join(code, f)));
    fs.cpSync(path.join(from, 'res'), path.join(main, 'res'), { recursive: true });
    return cfg;
  }]);
}

function withNames(config) {
  return withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem(
      Object.entries(STRINGS).map(([name, value]) => ({ $: { name }, _: value })), cfg.modResults,
    );
    return cfg;
  });
}

function withEntries(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.receiver = (app.receiver || []).filter((r) => r.$['android:name'] !== '.SafeSpendWidget');
    app.receiver.push({
      $: { 'android:name': '.SafeSpendWidget', 'android:exported': 'true', 'android:label': '@string/widget_label' },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
      'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/widget_safespend_info' } }],
    });
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    const isShare = (f) => (f.action || []).some((a) => a.$['android:name'] === 'android.intent.action.SEND');
    activity['intent-filter'] = (activity['intent-filter'] || []).filter((f) => !isShare(f));
    activity['intent-filter'].push({
      action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
      category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
      data: [{ $: { 'android:mimeType': 'text/plain' } }],
    });
    return cfg;
  });
}

const BEFORE = '    intent = ActivityExtras.sharedAsLink(intent)';
const AFTER = '    ActivityExtras.addShortcuts(this)\n    ActivityExtras.matchSystemButtons(this)\n    ActivityExtras.redrawForTextSize(this)';
const METHODS = `  override fun onNewIntent(intent: android.content.Intent) {
    super.onNewIntent(ActivityExtras.sharedAsLink(intent))
  }

  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    ActivityExtras.matchSystemButtons(this)
  }

  override fun onStop() {
    super.onStop()
    ActivityExtras.refreshWidget(this)
  }
`;

function withActivity(config) {
  return withMainActivity(config, (cfg) => {
    let src = cfg.modResults.contents;
    [
      ['safespend-before', BEFORE, /super\.onCreate\(/, 0],
      ['safespend-after', AFTER, /super\.onCreate\(/, 1],
      ['safespend-methods', METHODS, /Returns the name of the main component/, -1],
    ].forEach(([tag, newSrc, anchor, offset]) => { src = mergeContents({ tag, src, newSrc, anchor, offset, comment: '//' }).contents; });
    cfg.modResults.contents = src;
    return cfg;
  });
}

module.exports = (config) => [withFiles, withNames, withLook, withEntries, withActivity].reduce((c, plugin) => plugin(c), config);
