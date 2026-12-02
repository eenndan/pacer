### Fixed

- On a recording with GPS over only part of it, the IMU↔GPS cross-check compares the two only
  where both exist, says what it covered, and no longer calls a good accelerometer faulty.
- With under 35 s of driving on GPS the accelerometer is not judged, and DATA TRUST says why;
  the g the meter shows is unchanged.
- A recording with an accelerometer and no GPS trace no longer reads "no accelerometer in this
  recording": DATA TRUST, the g-meter button and Stats say it was not used, and why.
