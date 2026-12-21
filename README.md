# Holidays API for Google Sheets

Public holidays for 204 countries in Google Sheets, as formulas. Free, no API key.

A free tool from [bettersheets.co](https://bettersheets.co/holidays?ref=github). Get a ready-made copy of the sheet at [bettersheets.co/holidays](https://bettersheets.co/holidays?ref=github).

![=PUBLICHOLIDAYS for the United States in 2027](images/public-holidays-2027-us.jpg)

## What it does

It adds custom functions you can type in any cell:

| Formula | Returns |
|---|---|
| `=PUBLICHOLIDAYS("Canada", 2027)` | Every holiday in a year: date, day, name, nationwide or not, where, type. Add `TRUE` at the end for nationwide holidays only. |
| `=HOLIDAYSBETWEEN("UK", start, end)` | Holidays between two dates, across years if needed |
| `=LONGWEEKENDS("Australia", 2027)` | Every 3 and 4 day weekend, and which day to take off for the 4 day ones |
| `=HOLIDAYCOUNTRIES()` | All 204 countries the API covers |
| `=HOLIDAYS("US", 2027)` | The original function: date, name, local name, day |

Countries can be a name (`Canada`) or a 2 letter code (`CA`). `UK` and `USA` work too.

Dates come back as real dates, so `NETWORKDAYS`, `WORKDAY` and filters work on them. The Working days tab in the sheet uses this to count working days left in a year.

![Long weekends in the US in 2027](images/long-weekends-us.jpg)

## Install

**Copy the sheet.** The ready-made sheet has the example tabs (2027 US, UK, Canada, Australia, Long weekends, Between dates, Working days). Get it free at [bettersheets.co/holidays](https://bettersheets.co/holidays?ref=github).

**Or paste the script.**

1. Open a Google Sheet.
2. Go to **Extensions > Apps Script**.
3. Replace the contents of `Code.gs` with [`Code.gs`](Code.gs) from this repo and save.
4. Type `=PUBLICHOLIDAYS("US", 2027)` in a cell.

To build the example tabs, run `setupTemplate` once from the Apps Script editor. It skips any tab that already exists. `styleAllTabs` gives the tabs a pastel look; it changes formatting only.

## Permissions

The formulas fetch from the public holidays API. Running `setupTemplate` or `styleAllTabs` from the editor asks Google for:

- **Connect to an external service**: calls to `nagerholidays.com` and `date.nager.at`, the free holidays API
- **See, edit, create and delete your spreadsheets**: to add the example tabs and formatting to this sheet

No API key and no sign up. Nothing else is read or sent.

## Data and limits

- Holiday data comes from [Nager.Date](https://nagerholidays.com/api). It is free for private and non profit use; see its [terms](https://nagerholidays.com/legal/termsofservice).
- The API's v4 covers about one year back and five years ahead. The script tries v4 first and falls back to v3 while v3 still answers (v3 switches off on 2027-01-31).
- v4 gives the actual date of a holiday. When one lands on a weekend, your country may give the day off on Friday or Monday instead. `LONGWEEKENDS` flags these.
- Some countries, like United Arab Emirates and India, are not in the free API yet. You get a plain message in the cell instead of an error.
- Results are cached for 6 hours.

## Big Year

The same holidays API is built into Big Year Premium, a one page yearly calendar in Google Sheets. Pick a country and every holiday lands on its date. The free 2027 calendar is at [bettersheets.co/bigyear](https://bettersheets.co/bigyear?ref=github).

## License

MIT
