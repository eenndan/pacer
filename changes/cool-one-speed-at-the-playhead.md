### Fixed
- The chart readout and the datum line print the hero's speed at the playhead, one decimal finer:
  they read the plotted curve, so "speed 68.7 km/h" could sit under a hero "67 km/h".
- The chart readout's Δ at the playhead reads the hero's source, not the plotted curve, which sat
  up to 14 ms off it. Inside a GPS dropout the speed is the hero's sample, off the drawn line.
