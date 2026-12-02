### Fixed

- A recording with GPS over only part of it is cross-checked only where GPS exists, so a good
  accelerometer is no longer called faulty; DATA TRUST says what the check covered.
- With under 35 s of driving on GPS the accelerometer is not judged: the g-meter shows GPS g
  and DATA TRUST says it could not be checked, and why.
- A recording with an accelerometer and no GPS trace no longer reads "no accelerometer in this
  recording": DATA TRUST, the g-meter button and Stats say it was not used, and why.
