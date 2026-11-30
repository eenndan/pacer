### Fixed

- Stats, the report and laps.csv: "best rolling" no longer repeats the best lap without two clean
  laps in a row; it reads "needs 2 clean laps in a row", since such a loop needs laps back to back.
- With no complete lap, the hero's hover and its "vs ideal" chip state the no-laps cause the other
  panels give, instead of "Pacer found no corners".
- With no complete lap, the chart controls' tooltips state the same cause, and the messages advise
  the drag for a line you placed or a saved track's line the GPS trace never crosses.
