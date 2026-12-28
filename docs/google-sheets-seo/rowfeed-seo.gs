/**
 * Rowfeed SEO for Google Sheets
 * Search volume, CPC, competition, keyword difficulty and Domain Authority right in your sheet.
 * Setup: Extensions > Apps Script, paste this file, save, reload the sheet. A "Rowfeed SEO" menu appears.
 * Data comes from Rowfeed Actors on Apify and is billed to your own Apify account (the free plan covers 500 keywords and 100 domains a month).
 * Source and help: https://kristerkb-pixel.github.io/rowfeed-seo-mcp/google-sheets-seo/
 */
var ROWFEED_API = 'https://api.apify.com/v2/acts/';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Rowfeed SEO')
    .addItem('Search volume + CPC for selected keywords', 'rowfeedKeywordVolume')
    .addItem('Search volume + CPC + difficulty for selected keywords', 'rowfeedKeywordVolumeKd')
    .addItem('Domain Authority (DA/PA) for selected domains', 'rowfeedDaPa')
    .addSeparator()
    .addItem('Set country and language', 'rowfeedSetCountry')
    .addItem('Set Apify API token', 'rowfeedSetToken')
    .addToUi();
}

function rowfeedSetToken() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Apify API token',
    'Paste your token from console.apify.com > Settings > API & Integrations. It is stored only in your own Google account (user properties), never in the sheet.',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var t = r.getResponseText().trim();
  if (!t) { ui.alert('No token entered. Nothing was changed.'); return; }
  PropertiesService.getUserProperties().setProperty('ROWFEED_APIFY_TOKEN', t);
  ui.alert('Token saved. Select keywords or domains in one column and use the Rowfeed SEO menu.');
}

function rowfeedSetCountry() {
  var ui = SpreadsheetApp.getUi();
  var p = PropertiesService.getUserProperties();
  var r = ui.prompt('Country and language',
    'Country (for example United States, United Kingdom, Germany, India). Now: ' + (p.getProperty('ROWFEED_LOCATION') || 'United States'),
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  if (r.getResponseText().trim()) p.setProperty('ROWFEED_LOCATION', r.getResponseText().trim());
  var l = ui.prompt('Language', 'Language (for example English, German, Spanish). Now: ' + (p.getProperty('ROWFEED_LANGUAGE') || 'English'), ui.ButtonSet.OK_CANCEL);
  if (l.getSelectedButton() === ui.Button.OK && l.getResponseText().trim()) p.setProperty('ROWFEED_LANGUAGE', l.getResponseText().trim());
  ui.alert('Saved: ' + (p.getProperty('ROWFEED_LOCATION') || 'United States') + ' / ' + (p.getProperty('ROWFEED_LANGUAGE') || 'English'));
}

function rowfeedKeywordVolume() { rowfeedKeywords_(false); }
function rowfeedKeywordVolumeKd() { rowfeedKeywords_(true); }

function rowfeedKeywords_(withKd) {
  var sel = rowfeedSelection_('keywords', 1000);
  if (!sel) return;
  var p = PropertiesService.getUserProperties();
  var input = {
    mode: 'volume', keywords: sel.unique,
    location: p.getProperty('ROWFEED_LOCATION') || 'United States',
    language: p.getProperty('ROWFEED_LANGUAGE') || 'English',
    includeDifficulty: withKd, maxResults: sel.unique.length
  };
  var items = rowfeedRun_('rowfeed~keyword-search-volume', input);
  if (!items) return;
  var by = {}, err = '';
  items.forEach(function (it) {
    if (it.keyword) by[String(it.keyword).toLowerCase()] = it;
    if (!it.keyword && (it.errorMessage || it.error)) err = it.errorMessage || it.error;
  });
  var head = ['Search volume', 'CPC (USD)', 'Competition', 'Trend 3m %'];
  if (withKd) head.push('Keyword difficulty', 'Intent');
  var rows = sel.values.map(function (v) {
    var it = by[String(v).trim().toLowerCase()];
    if (!String(v).trim()) return head.map(function () { return ''; });
    if (!it) return [err ? 'no result: ' + err : 'no result'].concat(head.slice(1).map(function () { return ''; }));
    if (it.has_data === false) return [0, '', '', ''].concat(withKd ? ['', ''] : []);
    var r = [it.search_volume, it.cpc_usd, it.competition, it.trend_3m_pct];
    if (withKd) r.push(it.keyword_difficulty, it.search_intent);
    return r.map(function (x) { return x === null || x === undefined ? '' : x; });
  });
  rowfeedWrite_(sel, head, rows);
}

function rowfeedDaPa() {
  var sel = rowfeedSelection_('domains', 1000);
  if (!sel) return;
  var items = rowfeedRun_('rowfeed~da-pa-checker', { targets: sel.unique });
  if (!items) return;
  var by = {}, err = '';
  items.forEach(function (it) {
    if (!it.domain && (it.errorMessage || it.error)) err = it.errorMessage || it.error;
    [it.domain, it.page].forEach(function (k) { if (k) by[rowfeedHost_(k)] = it; });
  });
  var head = ['Domain Authority', 'Page Authority', 'Spam score'];
  var rows = sel.values.map(function (v) {
    if (!String(v).trim()) return ['', '', ''];
    var it = by[rowfeedHost_(v)];
    if (!it) return [err ? 'no result: ' + err : 'no result', '', ''];
    return [it.domain_authority, it.page_authority, it.spam_score].map(function (x) { return x === null || x === undefined ? '' : x; });
  });
  rowfeedWrite_(sel, head, rows);
}

function rowfeedHost_(s) {
  return String(s).trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
}

function rowfeedSelection_(what, max) {
  var ui = SpreadsheetApp.getUi();
  var range = SpreadsheetApp.getActiveRange();
  if (!range) { ui.alert('Select the cells with your ' + what + ' first (one column).'); return null; }
  var values = range.offset(0, 0, range.getNumRows(), 1).getValues().map(function (r) { return r[0]; });
  var seen = {}, unique = [];
  values.forEach(function (v) {
    var t = String(v).trim();
    if (t && !seen[t.toLowerCase()]) { seen[t.toLowerCase()] = 1; unique.push(t); }
  });
  if (!unique.length) { ui.alert('The selected cells are empty. Select a column with ' + what + '.'); return null; }
  if (unique.length > max) { ui.alert('Select at most ' + max + ' ' + what + ' at a time (you selected ' + unique.length + ').'); return null; }
  return { range: range, values: values, unique: unique };
}

function rowfeedRun_(actor, input) {
  var ui = SpreadsheetApp.getUi();
  var token = PropertiesService.getUserProperties().getProperty('ROWFEED_APIFY_TOKEN');
  if (!token) { rowfeedSetToken(); token = PropertiesService.getUserProperties().getProperty('ROWFEED_APIFY_TOKEN'); }
  if (!token) return null;
  SpreadsheetApp.getActiveSpreadsheet().toast('Fetching data, usually 5 to 60 seconds...', 'Rowfeed SEO', 60);
  var res = UrlFetchApp.fetch(ROWFEED_API + actor + '/run-sync-get-dataset-items?timeout=290&format=json', {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(input),
    headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  if (code === 401) { ui.alert('Apify did not accept the token. Use Rowfeed SEO > Set Apify API token.'); return null; }
  if (code === 408) { ui.alert('The run took longer than 5 minutes. Try fewer rows at a time.'); return null; }
  if (code >= 300) { ui.alert('Apify answered ' + code + ': ' + res.getContentText().slice(0, 300)); return null; }
  var items = JSON.parse(res.getContentText());
  return Array.isArray(items) ? items : [];
}

function rowfeedWrite_(sel, head, rows) {
  var sheet = sel.range.getSheet();
  var col = sel.range.getLastColumn() + 1, row = sel.range.getRow();
  var target = sheet.getRange(row, col, rows.length, head.length);
  var used = target.getValues().some(function (r) { return r.some(function (x) { return x !== ''; }); });
  if (used) {
    var ui = SpreadsheetApp.getUi();
    if (ui.alert('Overwrite cells?', 'The ' + head.length + ' columns to the right of your selection already contain data. Overwrite them with the results?', ui.ButtonSet.YES_NO) !== ui.Button.YES) {
      sheet.insertColumnsAfter(col - 1, head.length);
      target = sheet.getRange(row, col, rows.length, head.length);
    }
  }
  target.setValues(rows);
  if (row > 1) {
    var h = sheet.getRange(row - 1, col, 1, head.length);
    if (h.getValues()[0].every(function (x) { return x === ''; })) h.setValues([head]).setFontWeight('bold');
  }
  SpreadsheetApp.getActiveSpreadsheet().toast('Done: ' + rows.length + ' rows.', 'Rowfeed SEO', 5);
}
