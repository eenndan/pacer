-- The Records page is of one class, the newest record first, a page at a time (SRV-75; docs/research/many-drivers.md): all of the book went to a phone for the sixteen it shows.
CREATE INDEX held_new_in ON held(vehicle_class, at DESC, lap_id DESC);
