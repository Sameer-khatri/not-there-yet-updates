# Progress: what the numbers mean

- Day, week and month actual totals use valid recorded dates through the current
  personal app day. Future dates remain plans. Duplicate dates and record IDs do
  not count twice.
- Scheduled habits count once per routine chain and scheduled date. Schedule
  versions, pauses, resumed routines and retained historical completions are kept.
  Unscheduled days do not break streaks; an unfinished current day remains open.
- Focus timers and their mirrored saved-session records are not added twice.
  Study logs are shown separately because the app cannot infer whether manual
  study and timer entries describe overlapping real-world work.
- Workout days are dates with actual recorded sessions or exercise checkoffs.
  Completed sessions, partial sessions and completed routine checklists are separate
  metrics. A checklist is not invented as an additional workout session. Rest days
  require a saved rest entry and no recorded training on that date.
- Personal records use positive kg/km/reps from completed or partial saved workout
  sessions through the report's as-of date. Planned workouts and exercise targets
  do not create personal records.
- Sleep, water and screen averages exclude missing, blank and invalid entries.
  Explicit zero entries count. Screen breakdown averages use classified days and
  show their own day count; unclassified time is not labelled as scrolling.
- Money totals use recorded transactions, not inferred bank activity. Comparisons
  use the first matching number of days in both periods, including unequal months.
- Recorded-day history is scoped to the selected period and opens that exact date.
  New vocabulary reviews retain their dates even after later reviews of a word.
- New automatic reading completions track the saved entries that earned them.
  Moving/deleting those entries updates the automatic completion when its evidence
  is gone. Explicit manual checks and older completion flags are preserved instead
  of guessing their origin.
- Live timers are created for the current app day. A saved timed session remains
  attributed to its start app day if it crosses the boundary; it is not counted as
  two sessions. The chosen cutoff and historical dated records remain intact.

Validation: 28 automated Progress scenarios, existing screen/day/sleep and updater
tests, phone-width layout checks, history-link checks, and browser error checks.
Physical Android update installation was not tested during this release process.

Only feature code and assets are published. No user's personal records, photos,
recordings, backups, initial-state snapshot or private signing credentials are
included in the release.

## Choosing a report period

Day is the default. A date tap, date picker, header date arrow or Progress calendar
selection opens that date's Day report. Week/Month totals require explicitly
selecting those modes. Their totals cover the displayed range through the current
app day, so selecting another date within the same week previously showed the same
weekly value. That was a scope/navigation issue, not a copy of records between dates.

The date strip now shows daily counts, and future dates are labelled as plans.
Current-day Home values and the seven-day focus trend have separate labels.

## Live Home focus total

The Home card includes elapsed time from a running or paused session on its start app day, plus saved focus minutes. The timer itself still shows time remaining. Finishing saves elapsed time once; cancellation discards the current session. Reports and the seven-day graph use saved time only.

## Release 1.6 review

Charts use the same day-scoped report facts as export. The habit grid distinguishes
completed, missed, pending today, planned and not scheduled. A one-day move removes
the source opportunity and adds at most one on the destination date, with Undo.
Pausing suppresses moved upcoming occurrences. Completed records are protected.
Comparison uses equal elapsed portions of each period, never future plans.

Shelf expenses are product-linked Money transactions. Earlier shelf prices remain
labelled as legacy until explicitly linked or imported; they are not silently
charged against a bank account. One product can have many purchase transactions.
