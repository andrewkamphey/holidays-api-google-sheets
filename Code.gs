/**
 * HOLIDAYS API TEMPLATE by BetterSheets.co
 *
 * Public holidays for 204 countries, pulled into Google Sheets from the
 * free Nager.Date API. No API key, no sign up.
 *
 *   Docs:     https://nagerholidays.com/api
 *   Reference https://nagerholidays.com/scalar/#community-api-v4
 *   Coverage: https://nagerholidays.com/country/coverage
 *   Terms:    https://nagerholidays.com/legal/termsofservice
 *             (free for private and non profit use, commercial use asks
 *             you to sponsor the project on GitHub)
 *
 * FUNCTIONS YOU CAN TYPE IN A CELL
 *   =HOLIDAYS(code, year)                         the original, used on the HOLIDAYS tab
 *   =PUBLICHOLIDAYS(country, year, [nationwide])  every holiday in a year
 *   =HOLIDAYSBETWEEN(country, start, end, [nationwide])
 *   =LONGWEEKENDS(country, year)                  3 and 4 day weekends
 *   =HOLIDAYCOUNTRIES()                           every country the API covers
 *
 * LIMITS
 *   The API has two versions. v4 (current) covers about one year back and
 *   five years ahead (2025 to 2031 when this was written). v3 covers older
 *   and later years but switches off on 2027-01-31. These functions try v4
 *   first and fall back to v3 while it still answers.
 *   v4 gives the actual date of a holiday. When it lands on a weekend your
 *   country may give the day off on Friday or Monday instead; check that.
 *   Results are cached for 6 hours so the sheet stays fast and polite.
 *   Google allows about 20,000 URL fetches a day on a free account.
 *
 * SETUP
 *   setupTemplate() builds the Start here tab and the example tabs.
 *   Run it once from the editor. It skips any tab that already exists.
 */

var API_V4 = 'https://nagerholidays.com/api/v4/';
var API_V3 = 'https://date.nager.at/api/v3/';
var CACHE_SECONDS = 21600; // 6 hours, the most CacheService allows
var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];


/**
 * The original function. Lists a year of holidays for a 2 letter country code.
 *
 * Inputs: code like "US" (the HOLIDAYS tab looks it up from the CODES tab), year like 2027.
 * Output: DATE, HOLIDAY, LOCAL NAME, DAY. DAY replaced LAUNCH YEAR, which the
 * API almost never fills in.
 * Uses v3, which still has the LOCAL NAME column. If v3 stops answering
 * (it switches off 2027-01-31) it falls back to v4 and LOCAL NAME is blank.
 * Errors: a country the API does not cover, like United Arab Emirates,
 * shows a plain message instead of breaking.
 *
 * @param {string} country Two letter country code, like "US".
 * @param {number} year Year, like 2027.
 * @return Holidays with a header row.
 * @customfunction
 */
function HOLIDAYS(country, year) {
  var code = String(country || '').trim().toUpperCase();
  var holidayArray = [['DATE', 'HOLIDAY', 'LOCAL NAME', 'DAY']];
  var response = fetchUrl_(API_V3 + 'publicholidays/' + year + '/' + code);
  if (response.code === 200) {
    var holidays = JSON.parse(response.text);
    for (var i = 0; i < holidays.length; i++) {
      holidayArray.push([holidays[i].date, holidays[i].name, holidays[i].localName,
        DAY_NAMES[toDate_(holidays[i].date).getDay()]]);
    }
    return holidayArray;
  }
  if (response.code === 204 || response.code === 404) return [[noDataMessage_(code)]];

  // v3 is gone or failing, use v4 instead
  var result = getHolidays_(code, year);
  if (result.error) return [[result.error]];
  result.holidays.forEach(function (h) {
    holidayArray.push([h.date, h.name, '', DAY_NAMES[toDate_(h.date).getDay()]]);
  });
  return holidayArray;
}


/**
 * Every public holiday for one country in one year.
 *
 * Inputs:
 *   country     Name or 2 letter code: "Canada", "CA", "UK" all work.
 *   year        Like 2027.
 *   nationwide  Optional. TRUE shows only holidays for the whole country.
 *               FALSE or blank also shows state and province holidays.
 * Output: DATE, DAY, HOLIDAY, NATIONWIDE, WHERE, TYPE. DATE is a real date,
 *   so it works with NETWORKDAYS, WORKDAY and date filters.
 * Errors: a plain message in the cell, for example when the country is not covered.
 *
 * @param {string} country Country name or code, like "Canada" or "CA".
 * @param {number} year Year, like 2027.
 * @param {boolean} nationwide Optional. TRUE for nationwide holidays only.
 * @return Holidays with a header row.
 * @customfunction
 */
function PUBLICHOLIDAYS(country, year, nationwide) {
  var result = getHolidays_(country, year);
  if (result.error) return [[result.error]];
  return holidayRows_(result.holidays, nationwide);
}


/**
 * Public holidays between two dates, across years if needed.
 *
 * Inputs: country (name or code), start date, end date, optional nationwide TRUE/FALSE.
 * Output: same columns as PUBLICHOLIDAYS. Up to 10 years at a time.
 *
 * @param {string} country Country name or code.
 * @param {Date} start First date to include.
 * @param {Date} end Last date to include.
 * @param {boolean} nationwide Optional. TRUE for nationwide holidays only.
 * @return Holidays with a header row.
 * @customfunction
 */
function HOLIDAYSBETWEEN(country, start, end, nationwide) {
  if (!(start instanceof Date) || !(end instanceof Date)) {
    return [['Start and end need to be dates, like 2027-01-01.']];
  }
  if (end < start) return [['The end date is before the start date.']];
  if (end.getFullYear() - start.getFullYear() > 9) return [['Pick a range of 10 years or less.']];

  var startKey = sheetIso_(start);
  var endKey = sheetIso_(end);
  var all = [];
  for (var y = Number(startKey.slice(0, 4)); y <= Number(endKey.slice(0, 4)); y++) {
    var result = getHolidays_(country, y);
    if (result.error) return [[result.error]];
    all = all.concat(result.holidays);
  }
  var inRange = all.filter(function (h) { return h.date >= startKey && h.date <= endKey; });
  var rows = holidayRows_(inRange, nationwide);
  if (rows.length === 1) rows.push(['No holidays in this range.', '', '', '', '', '']);
  return rows;
}


/**
 * Long weekends in a year, using nationwide holidays only.
 *
 * A long weekend is 3 or more days off in a row with a weekend in it.
 * When one day off would turn a holiday into 4 days off (a Tuesday or a
 * Thursday holiday), it shows which day to take.
 * Holidays that land on a Saturday or Sunday are listed with a note,
 * because many countries move the day off and the API does not say so.
 *
 * Output: STARTS, ENDS, DAYS OFF, VACATION DAYS, TAKE OFF, HOLIDAY.
 *
 * @param {string} country Country name or code.
 * @param {number} year Year, like 2027.
 * @return Long weekends with a header row.
 * @customfunction
 */
function LONGWEEKENDS(country, year) {
  var result = getHolidays_(country, year);
  if (result.error) return [[result.error]];

  var names = {}; // date -> holiday names
  result.holidays.forEach(function (h) {
    if (!h.nationalHoliday) return;
    names[h.date] = names[h.date] ? names[h.date] + ', ' + h.name : h.name;
  });
  var isOff = function (d) {
    var day = d.getDay();
    return day === 0 || day === 6 || names[isoDate_(d)] !== undefined;
  };
  // Walk out from a day to the edges of its run of days off
  var runAround = function (d, extraOff) {
    var off = function (x) { return isOff(x) || (extraOff && isoDate_(x) === isoDate_(extraOff)); };
    var first = new Date(d), last = new Date(d);
    while (off(addDays_(first, -1))) first = addDays_(first, -1);
    while (off(addDays_(last, 1))) last = addDays_(last, 1);
    return { first: first, last: last, days: Math.round((last - first) / 86400000) + 1 };
  };
  var namesIn = function (first, last) {
    var list = [];
    for (var d = new Date(first); d <= last; d = addDays_(d, 1)) {
      if (names[isoDate_(d)]) list.push(names[isoDate_(d)]);
    }
    return list.join(', ');
  };

  var rows = [['STARTS', 'ENDS', 'DAYS OFF', 'VACATION DAYS', 'TAKE OFF', 'HOLIDAY']];
  var seen = {};
  Object.keys(names).sort().forEach(function (key) {
    var d = toDate_(key);
    var day = d.getDay();
    if (day === 0 || day === 6) {
      rows.push([sheetDate_(key), sheetDate_(key), '', '', '', names[key] + ' (lands on a ' + DAY_NAMES[day] + ', check if the day off moves)']);
      return;
    }
    var run = runAround(d);
    if (run.days >= 3) {
      if (seen[isoDate_(run.first)]) return;
      seen[isoDate_(run.first)] = true;
      rows.push([sheetDate_(isoDate_(run.first)), sheetDate_(isoDate_(run.last)), run.days, 0, '', namesIn(run.first, run.last)]);
      return;
    }
    // One extra day off next to the holiday, pick whichever gives the longer break
    var best = null;
    [addDays_(run.first, -1), addDays_(run.last, 1)].forEach(function (bridge) {
      var bridged = runAround(d, bridge);
      if (bridged.days >= 4 && (!best || bridged.days > best.run.days)) best = { run: bridged, bridge: bridge };
    });
    if (best && !seen[isoDate_(best.run.first)]) {
      seen[isoDate_(best.run.first)] = true;
      rows.push([sheetDate_(isoDate_(best.run.first)), sheetDate_(isoDate_(best.run.last)), best.run.days, 1,
        DAY_NAMES[best.bridge.getDay()] + ' ' + isoDate_(best.bridge), namesIn(best.run.first, best.run.last)]);
    }
  });
  if (rows.length === 1) rows.push(['No long weekends found.', '', '', '', '', '']);
  return rows;
}


/**
 * Every country the API covers, as CODE and COUNTRY.
 * Use it to check a country before building something on it.
 *
 * @return Countries with a header row.
 * @customfunction
 */
function HOLIDAYCOUNTRIES() {
  var countries = getCountries_();
  if (!countries) return [['Could not reach the holidays API. Try again in a minute.']];
  return [['CODE', 'COUNTRY']].concat(countries.map(function (c) { return [c.countryCode, c.name]; }));
}


// ---------------------------------------------------------------------------
// Helpers. Names ending in _ are private: they cannot be typed in a cell.
// ---------------------------------------------------------------------------

/**
 * Fetches a year of holidays. Returns {holidays: [...]} or {error: 'message'}.
 * Each holiday has date (YYYY-MM-DD), name, nationalHoliday, subdivisionCodes, holidayTypes.
 */
function getHolidays_(country, year) {
  var code = resolveCountry_(country);
  if (code.error) return code;
  year = Number(year);
  if (!year || year < 1900 || year > 2200) return { error: 'Year should be a number like 2027.' };

  var cache = CacheService.getScriptCache();
  var cacheKey = 'holidays_' + code.code + '_' + year;
  var cached = cache.get(cacheKey);
  if (cached) return { holidays: JSON.parse(cached) };

  var response = fetchUrl_(API_V4 + 'Holidays/' + code.code + '/' + year);
  var holidays = null;
  if (response.code === 200) {
    holidays = JSON.parse(response.text);
  } else if (response.code === 204 || response.code === 404) {
    return { error: noDataMessage_(code.code) };
  } else if (response.code === 400) {
    // v4 only covers a few years. Try v3 while it is still running.
    var old = fetchUrl_(API_V3 + 'PublicHolidays/' + year + '/' + code.code);
    if (old.code !== 200) return { error: 'No holiday data for ' + year + ' yet. The free API covers about 2025 to 2031.' };
    holidays = JSON.parse(old.text).map(function (h) {
      return { date: h.date, name: h.name, nationalHoliday: h.global, subdivisionCodes: h.counties, holidayTypes: h.types };
    });
  } else {
    return { error: 'The holidays API did not answer (status ' + response.code + '). Try again in a minute.' };
  }
  try { cache.put(cacheKey, JSON.stringify(holidays), CACHE_SECONDS); } catch (e) { /* too big to cache, fine */ }
  return { holidays: holidays };
}

/** Turns "Canada", "ca", "UK" or "United Kingdom" into {code: 'CA'} or {error: 'message'}. */
function resolveCountry_(country) {
  var input = String(country || '').trim();
  if (!input) return { error: 'Type a country name or 2 letter code, like Canada or CA.' };
  var upper = input.toUpperCase();
  if (upper === 'UK') return { code: 'GB' };
  if (upper === 'USA') return { code: 'US' };
  if (/^[A-Z]{2}$/.test(upper)) return { code: upper };

  var countries = getCountries_();
  if (!countries) return { error: 'Could not reach the holidays API. Try again in a minute.' };
  for (var i = 0; i < countries.length; i++) {
    if (countries[i].name.toLowerCase() === input.toLowerCase()) return { code: countries[i].countryCode };
  }
  return { error: 'No holiday data for ' + input + '. Use a 2 letter code, or see the list with =HOLIDAYCOUNTRIES()' };
}

/** The API's list of covered countries, cached. Returns null if the API is down. */
function getCountries_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get('countries');
  if (cached) return JSON.parse(cached);
  var response = fetchUrl_(API_V4 + 'Countries/Available');
  if (response.code !== 200) return null;
  cache.put('countries', response.text, CACHE_SECONDS);
  return JSON.parse(response.text);
}

/** Fetches a URL without throwing on 404 or 400, returns {code, text}. */
function fetchUrl_(url) {
  try {
    var response = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    return { code: response.getResponseCode(), text: response.getContentText() };
  } catch (e) {
    return { code: 0, text: String(e) };
  }
}

function noDataMessage_(code) {
  return 'No holiday data for ' + code + '. The free API covers 204 countries, see =HOLIDAYCOUNTRIES()';
}

/** Holiday objects to sheet rows with a header. */
function holidayRows_(holidays, nationwide) {
  var rows = [['DATE', 'DAY', 'HOLIDAY', 'NATIONWIDE', 'WHERE', 'TYPE']];
  holidays.forEach(function (h) {
    if (nationwide === true && !h.nationalHoliday) return;
    var d = toDate_(h.date);
    var where = h.subdivisionCodes ? h.subdivisionCodes.map(function (s) { return s.split('-')[1] || s; }).join(', ') : 'Everywhere';
    rows.push([sheetDate_(h.date), DAY_NAMES[d.getDay()], h.name, h.nationalHoliday ? 'Yes' : 'No', where, (h.holidayTypes || []).join(', ')]);
  });
  return rows;
}

/** "2027-07-04" to a Date at noon, for weekday maths inside the script. */
function toDate_(iso) {
  var p = iso.split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12);
}

/** "2027-07-04" to midnight in the spreadsheet's time zone, so the cell shows that exact date. */
function sheetDate_(iso) {
  return Utilities.parseDate(iso, sheetTimeZone_(), 'yyyy-MM-dd');
}

/** A date from a cell to "2027-07-04", read in the spreadsheet's time zone. */
function sheetIso_(d) {
  return Utilities.formatDate(d, sheetTimeZone_(), 'yyyy-MM-dd');
}

function sheetTimeZone_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
}

function isoDate_(d) {
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

function addDays_(d, n) {
  var copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
}


// ---------------------------------------------------------------------------
// One time setup: builds Start here and the example tabs.
// Run setupTemplate from the editor. Existing tabs are never changed.
// ---------------------------------------------------------------------------

var STYLE = {
  font: 'Inter',
  dark: '#1f2937',
  accent: '#0f9d58',
  input: '#fff8e1',
  muted: '#6b7280'
};

function setupTemplate() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  buildStartHere_(ss);
  buildCountryTab_(ss, '2027 US', 'United States', 'US');
  buildCountryTab_(ss, '2027 UK', 'United Kingdom', 'GB');
  buildCountryTab_(ss, '2027 Canada', 'Canada', 'CA');
  buildCountryTab_(ss, '2027 Australia', 'Australia', 'AU');
  buildLongWeekends_(ss);
  buildBetween_(ss);
  buildWorkingDays_(ss);
  var start = ss.getSheetByName('Start here');
  ss.setActiveSheet(start);
  ss.moveActiveSheet(1);
}

function newTab_(ss, name) {
  if (ss.getSheetByName(name)) return null; // never touch a tab that exists
  var sheet = ss.insertSheet(name);
  sheet.getRange('A:Z').setFontFamily(STYLE.font).setFontSize(11).setVerticalAlignment('middle');
  sheet.setHiddenGridlines(true);
  return sheet;
}

function title_(sheet, text, subtitle) {
  sheet.getRange('A1').setValue(text).setFontSize(20).setFontWeight('bold').setFontColor(STYLE.dark);
  sheet.getRange('A2').setValue(subtitle).setFontColor(STYLE.muted);
  sheet.setRowHeight(1, 44);
}

function input_(sheet, row, label, value, note) {
  sheet.getRange(row, 1).setValue(label).setFontWeight('bold');
  var cell = sheet.getRange(row, 2).setValue(value).setBackground(STYLE.input)
    .setBorder(true, true, true, true, false, false, '#f2c94c', SpreadsheetApp.BorderStyle.SOLID);
  if (note) sheet.getRange(row, 3).setValue(note).setFontColor(STYLE.muted);
  return cell;
}

function header_(range) {
  range.setBackground(STYLE.dark).setFontColor('#ffffff').setFontWeight('bold');
}

function bigYearLink_(sheet, cell) {
  sheet.getRange(cell)
    .setFormula('=HYPERLINK("https://bettersheets.co/bigyear", "Plan around these holidays with the Big Year calendar")')
    .setFontColor(STYLE.accent).setFontWeight('bold');
}

function buildStartHere_(ss) {
  var sheet = newTab_(ss, 'Start here');
  if (!sheet) return;
  title_(sheet, 'Holidays API for Google Sheets', 'Public holidays for 204 countries. Free, no API key.');
  var lines = [
    ['How to use it', ''],
    ['Step 1', 'Open any tab below and change the yellow cells. Everything else fills in by itself.'],
    ['Step 2', 'Type a country name (Canada) or a 2 letter code (CA). UK and USA work too.'],
    ['Step 3', 'The first load takes a few seconds while Sheets asks the API. After that it is cached.'],
    ['', ''],
    ['The tabs', ''],
    ['2027 US, UK, Canada, Australia', 'Every holiday in 2027. Tick Nationwide only to hide state and province days.'],
    ['Long weekends', 'Every 3 and 4 day weekend in a year, and which day to take off for the 4 day ones.'],
    ['Between dates', 'Holidays between any two dates, even across years.'],
    ['Working days', 'Working days left between two dates, after weekends and holidays.'],
    ['HOLIDAYS', 'The original tab. Pick a country in A1 and a year in B1.'],
    ['CODES', 'Country names and codes.'],
    ['', ''],
    ['Formulas you can use anywhere', ''],
    ["'=PUBLICHOLIDAYS(\"Canada\", 2027)", 'Every holiday in a year. Add TRUE at the end for nationwide only.'],
    ["'=HOLIDAYSBETWEEN(\"UK\", start, end)", 'Holidays between two dates.'],
    ["'=LONGWEEKENDS(\"Australia\", 2027)", 'Long weekends in a year.'],
    ["'=HOLIDAYCOUNTRIES()", 'All 204 countries the API covers.'],
    ['', ''],
    ['Good to know', ''],
    ['Weekends', 'Dates are the real holiday date. If one lands on a weekend, your country may move the day off.'],
    ['Years', 'The free API covers about one year back and five years ahead.'],
    ['Missing countries', 'Some countries, like United Arab Emirates and India, are not in the free API yet. You get a message instead of an error.'],
    ['Data source', 'Nager.Date, nagerholidays.com/api. Free for private and non profit use.']
  ];
  sheet.getRange(4, 1, lines.length, 2).setValues(lines).setWrap(true);
  [4, 9, 17, 23].forEach(function (r) {
    sheet.getRange(r, 1, 1, 2).setFontSize(13).setFontWeight('bold').setFontColor(STYLE.accent);
  });
  sheet.getRange('A18:A21').setFontFamily('Roboto Mono');
  sheet.setColumnWidth(1, 300);
  sheet.setColumnWidth(2, 620);
  bigYearLink_(sheet, 'A29');
  sheet.getRange('A30').setFormula('=HYPERLINK("https://bettersheets.co", "Made by BetterSheets.co")').setFontColor(STYLE.muted);
}

function buildCountryTab_(ss, name, country, code) {
  var sheet = newTab_(ss, name);
  if (!sheet) return;
  title_(sheet, 'Public holidays in ' + country + ', 2027', 'Change the yellow cells to see any country and year.');
  input_(sheet, 4, 'Country', code, 'Name or 2 letter code');
  input_(sheet, 5, 'Year', 2027);
  input_(sheet, 6, 'Nationwide only', false, 'Tick to hide state and province holidays').insertCheckboxes();
  sheet.getRange('A8').setValue('Holidays').setFontWeight('bold');
  sheet.getRange('B8').setFormula('=COUNTA(A11:A)').setHorizontalAlignment('left');
  bigYearLink_(sheet, 'D8');
  sheet.getRange('A10').setFormula('=PUBLICHOLIDAYS(B4, B5, B6)');
  styleTable_(sheet, 10, 6);
}

function buildLongWeekends_(ss) {
  var sheet = newTab_(ss, 'Long weekends');
  if (!sheet) return;
  title_(sheet, 'Long weekends finder', '3 and 4 day weekends from nationwide holidays. Change the yellow cells.');
  input_(sheet, 4, 'Country', 'US', 'Name or 2 letter code');
  input_(sheet, 5, 'Year', 2027);
  bigYearLink_(sheet, 'D5');
  sheet.getRange('A7').setFormula('=LONGWEEKENDS(B4, B5)');
  styleTable_(sheet, 7, 6);
  sheet.getRange('A8:B').setNumberFormat('ddd d mmm yyyy');
  sheet.setColumnWidth(3, 100);
  sheet.setColumnWidth(4, 140);
  sheet.setColumnWidth(5, 180);
  sheet.setColumnWidth(6, 420);
}

function buildBetween_(ss) {
  var sheet = newTab_(ss, 'Between dates');
  if (!sheet) return;
  title_(sheet, 'Holidays between two dates', 'Works across years. Change the yellow cells.');
  input_(sheet, 4, 'Country', 'UK', 'Name or 2 letter code');
  input_(sheet, 5, 'Start', sheetDate_('2026-12-01')).setNumberFormat('yyyy-mm-dd');
  input_(sheet, 6, 'End', sheetDate_('2027-02-28')).setNumberFormat('yyyy-mm-dd');
  input_(sheet, 7, 'Nationwide only', false).insertCheckboxes();
  bigYearLink_(sheet, 'D7');
  sheet.getRange('A9').setFormula('=HOLIDAYSBETWEEN(B4, B5, B6, B7)');
  styleTable_(sheet, 9, 6);
}

function buildWorkingDays_(ss) {
  var sheet = newTab_(ss, 'Working days');
  if (!sheet) return;
  title_(sheet, 'Working days left', 'Weekdays between two dates, minus nationwide holidays.');
  input_(sheet, 4, 'Country', 'Canada', 'Name or 2 letter code');
  input_(sheet, 5, 'From', sheetDate_('2027-01-01')).setNumberFormat('yyyy-mm-dd');
  input_(sheet, 6, 'To', sheetDate_('2027-12-31')).setNumberFormat('yyyy-mm-dd');
  sheet.getRange('A8').setValue('Weekdays').setFontWeight('bold');
  sheet.getRange('B8').setFormula('=NETWORKDAYS(B5, B6)');
  sheet.getRange('A9').setValue('Holidays on weekdays').setFontWeight('bold');
  sheet.getRange('B9').setFormula('=B8 - B10');
  sheet.getRange('A10').setValue('Working days').setFontWeight('bold').setFontSize(14);
  sheet.getRange('B10').setFormula('=IFERROR(NETWORKDAYS(B5, B6, FILTER(A14:A, ISNUMBER(A14:A))), B8)').setFontSize(14).setFontWeight('bold').setFontColor(STYLE.accent);
  sheet.getRange('B8:B10').setHorizontalAlignment('left');
  sheet.getRange('C10').setValue('Tip: set From to =TODAY() for working days left this year.').setFontColor(STYLE.muted);
  bigYearLink_(sheet, 'D6');
  sheet.getRange('A13').setFormula('=HOLIDAYSBETWEEN(B4, B5, B6, TRUE)');
  styleTable_(sheet, 13, 6);
}

/** Header row styling, banded rows, date format, widths, freeze. */
function styleTable_(sheet, headerRow, cols) {
  header_(sheet.getRange(headerRow, 1, 1, cols));
  sheet.getRange(headerRow + 1, 1, 400, 1).setNumberFormat('yyyy-mm-dd');
  sheet.getRange(headerRow + 1, 1, 400, cols).applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, false, false);
  sheet.setFrozenRows(headerRow);
  sheet.setColumnWidth(1, 150);
  sheet.setColumnWidth(2, 130);
  sheet.setColumnWidth(3, 320);
  sheet.setColumnWidth(4, 110);
  sheet.setColumnWidth(5, 220);
  sheet.setColumnWidth(6, 160);
}


// ---------------------------------------------------------------------------
// Pastel template look for the HOLIDAYS tab. Formatting only: values, the
// dropdown in A1, the year in B1 and the formula in A2 are not touched.
// Each date gets its month's pastel colour. Run styleHolidaysTab any time.
// ---------------------------------------------------------------------------

var PASTEL = {
  font: 'Nunito',
  ink: '#2d2a32',
  soft: '#8a8494',
  titleBand: '#f7f2ff',
  year: '#b57bc9',
  header: '#ece5fb',
  headerInk: '#6b5b95',
  line: '#efeaf5',
  // [fill, text] for January to December
  months: [
    ['#dce9fb', '#2f5aa8'], ['#fde2ea', '#b4365f'], ['#dff5e3', '#2e7d4f'],
    ['#fff1cc', '#8a6100'], ['#efe3fb', '#6b3fa0'], ['#d9f3f3', '#21777a'],
    ['#ffe3d3', '#b5542a'], ['#fbe7c6', '#8f5a16'], ['#e3e8fb', '#4152a3'],
    ['#ffdfe8', '#a8385c'], ['#ebe4da', '#6e5a43'], ['#e2f2dc', '#3f7a2c']
  ]
};

function styleHolidaysTab() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('HOLIDAYS');
  if (!sheet) throw new Error('No HOLIDAYS tab found.');
  var lastRow = 80;

  sheet.getBandings().forEach(function (b) { b.remove(); });
  sheet.setHiddenGridlines(true);

  // Clean white page
  var canvas = sheet.getRange(1, 1, Math.max(sheet.getMaxRows(), lastRow), sheet.getMaxColumns());
  canvas.setBackground('#ffffff').setFontColor(PASTEL.ink).setFontFamily(PASTEL.font)
    .setFontSize(12).setFontWeight('normal').setFontStyle('normal').setVerticalAlignment('middle')
    .setBorder(false, false, false, false, false, false);

  // Row 1: country and year on a soft lavender band
  sheet.setRowHeight(1, 72);
  sheet.getRange('A1:D1').setBackground(PASTEL.titleBand);
  sheet.getRange('A1').setFontSize(22).setFontWeight('bold').setFontColor(PASTEL.ink);
  sheet.getRange('B1').setFontSize(22).setFontWeight('bold').setFontColor(PASTEL.year).setHorizontalAlignment('left');

  // Row 2: column labels
  sheet.setRowHeight(2, 36);
  sheet.getRange('A2:D2').setBackground(PASTEL.header).setFontSize(10).setFontWeight('bold')
    .setFontColor(PASTEL.headerInk);

  // Holiday rows: roomy, thin lines, quiet local names
  var n = lastRow - 2;
  sheet.setRowHeightsForced(3, n, 34);
  sheet.getRange(3, 1, n, 4).setBorder(null, null, null, null, null, true, PASTEL.line, SpreadsheetApp.BorderStyle.SOLID);
  sheet.getRange(3, 1, n, 1).setFontWeight('bold').setFontSize(11).setHorizontalAlignment('center');
  sheet.getRange(3, 2, n, 1).setFontWeight('bold').setFontColor(PASTEL.ink);
  sheet.getRange(3, 3, n, 1).setFontStyle('italic').setFontColor(PASTEL.soft);
  sheet.getRange(3, 4, n, 1).setFontColor(PASTEL.headerInk).setHorizontalAlignment('center');
  sheet.getRange('A2').setHorizontalAlignment('center');
  sheet.getRange('D2').setHorizontalAlignment('center');

  // Each date in its month's colour. Dates come in as text like 2027-01-01.
  var dates = sheet.getRange(3, 1, n, 1);
  var keep = sheet.getConditionalFormatRules().filter(function (rule) {
    return !rule.getRanges().some(function (r) { return r.getA1Notation() === dates.getA1Notation(); });
  });
  var monthRules = PASTEL.months.map(function (colors, i) {
    var mm = ('0' + (i + 1)).slice(-2);
    return SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=MID($A3, 6, 2)="' + mm + '"')
      .setBackground(colors[0]).setFontColor(colors[1])
      .setRanges([dates]).build();
  });
  sheet.setConditionalFormatRules(keep.concat(monthRules));

  sheet.setColumnWidth(1, 210);
  sheet.setColumnWidth(2, 440);
  sheet.setColumnWidth(3, 440);
  sheet.setColumnWidth(4, 140);
  sheet.setFrozenRows(2);
}


/**
 * Gives every tab the same pastel look as HOLIDAYS. Formatting only: no
 * values, inputs or formulas change. Run styleAllTabs any time.
 */
function styleAllTabs() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  styleHolidaysTab();
  pastelStartHere_(ss.getSheetByName('Start here'));
  ['2027 US', '2027 UK', '2027 Canada', '2027 Australia'].forEach(function (name) {
    pastelTab_(ss.getSheetByName(name), 10, 6, 1);
  });
  pastelTab_(ss.getSheetByName('Long weekends'), 7, 6, 2);
  pastelTab_(ss.getSheetByName('Between dates'), 9, 6, 1);
  pastelTab_(ss.getSheetByName('Working days'), 13, 6, 1);
  var working = ss.getSheetByName('Working days');
  if (working) working.getRange('B10').setFontColor(PASTEL.year).setFontSize(18);
}

/** Fonts, title band, soft yellow inputs and purple links shared by every tab. */
function pastelBase_(sheet) {
  sheet.getBandings().forEach(function (b) { b.remove(); });
  sheet.setHiddenGridlines(true);
  var all = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns());
  all.setFontFamily(PASTEL.font).setFontColor(PASTEL.ink);

  sheet.setRowHeight(1, 64);
  sheet.getRange(1, 1, 1, 6).setBackground(PASTEL.titleBand);
  sheet.getRange('A1').setFontSize(22).setFontWeight('bold');
  sheet.getRange('A2').setFontColor(PASTEL.soft);

  // Yellow input cells become a softer yellow; links turn purple
  var range = sheet.getRange(1, 1, Math.min(sheet.getMaxRows(), 40), 6);
  var backgrounds = range.getBackgrounds();
  var formulas = range.getFormulas();
  for (var r = 0; r < backgrounds.length; r++) {
    for (var c = 0; c < backgrounds[r].length; c++) {
      var cell = range.getCell(r + 1, c + 1);
      if (backgrounds[r][c] === STYLE.input) {
        cell.setBackground('#fff6d6').setBorder(true, true, true, true, false, false, '#f1d98a', SpreadsheetApp.BorderStyle.SOLID);
      }
      if (formulas[r][c].indexOf('HYPERLINK') !== -1) cell.setFontColor(PASTEL.year).setFontWeight('bold');
    }
  }
}

function pastelStartHere_(sheet) {
  if (!sheet) return;
  pastelBase_(sheet);
  [4, 9, 17, 23].forEach(function (r) {
    sheet.getRange(r, 1, 1, 2).setFontColor(PASTEL.headerInk).setBackground(PASTEL.header);
    sheet.setRowHeight(r, 32);
  });
  sheet.getRange('A18:A21').setFontFamily('Roboto Mono').setFontColor(PASTEL.headerInk);
}

/**
 * Pastel table: lavender header, thin lines, and each date tinted by month.
 * headerRow is the row with the column labels, dateCols how many columns from A hold dates.
 */
function pastelTab_(sheet, headerRow, cols, dateCols) {
  if (!sheet) return;
  pastelBase_(sheet);
  var n = 400;
  sheet.getRange(headerRow, 1, 1, cols).setBackground(PASTEL.header).setFontColor(PASTEL.headerInk)
    .setFontWeight('bold').setFontSize(10);
  sheet.setRowHeight(headerRow, 32);
  var body = sheet.getRange(headerRow + 1, 1, n, cols);
  body.setBackground('#ffffff').setBorder(null, null, null, null, null, true, PASTEL.line, SpreadsheetApp.BorderStyle.SOLID);
  sheet.setRowHeightsForced(headerRow + 1, n, 28);
  sheet.getRange(headerRow + 1, 3, n, 1).setFontWeight('bold');

  var dates = sheet.getRange(headerRow + 1, 1, n, dateCols);
  dates.setHorizontalAlignment('center').setFontWeight('bold');
  var first = dates.getCell(1, 1).getA1Notation(); // relative, so each cell checks itself
  var keep = sheet.getConditionalFormatRules().filter(function (rule) {
    return !rule.getRanges().some(function (r) { return r.getA1Notation() === dates.getA1Notation(); });
  });
  var monthRules = PASTEL.months.map(function (colors, i) {
    return SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied('=AND(ISNUMBER(' + first + '), MONTH(' + first + ')=' + (i + 1) + ')')
      .setBackground(colors[0]).setFontColor(colors[1])
      .setRanges([dates]).build();
  });
  sheet.setConditionalFormatRules(keep.concat(monthRules));
}
