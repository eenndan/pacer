// Spike (a): a minimal browser-shaped surface, ONLY to measure what a real module would weigh
// (no driver, no printf): a C ABI over Laps + the GPMF reader. Not a proposed API.
#include <cstdint>
#include <vector>

#include <pacer/gps-source/gps-source.hpp>
#include <pacer/laps/laps.hpp>

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define API extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define API extern "C"
#endif

using namespace pacer;

API Laps *laps_new() { return new Laps(); }
API void laps_free(Laps *l) { delete l; }
// rows of 8 doubles: lat lon alt full ground timestamp_ms dop t
API void laps_add_points(Laps *l, const double *rows, uint32_t n) {
  for (uint32_t i = 0; i < n; ++i) {
    const double *r = rows + 8 * i;
    GPSSample s{r[0], r[1], r[2], r[3], r[4], int64_t(r[5]), r[6], 3};
    l->AddPoint(s, r[7]);
  }
}
API void laps_set_origin(Laps *l, double lat, double lon, double alt) {
  GPSSample o{};
  o.lat = lat;
  o.lon = lon;
  o.altitude = alt;
  l->SetCoordinateSystem(CoordinateSystem(o));
}
API void laps_set_start(Laps *l, double x0, double y0, double x1, double y1) {
  l->sectors.start_line = Segment{{x0, y0}, {x1, y1}};
}
API void laps_update(Laps *l) { l->Update(); }
API uint32_t laps_count(const Laps *l) { return uint32_t(l->LapsCount()); }
API double laps_time(const Laps *l, uint32_t i) { return l->LapTime(i); }
// writes 5*n doubles (times xs ys speed cum) into out (caller-sized via laps_sample_count)
API uint32_t laps_sample_count(const Laps *l, uint32_t i) { return uint32_t(l->SampleCount(i)); }
API void laps_columns(const Laps *l, uint32_t i, double *out) {
  LapArrays a = l->LapColumns(i);
  size_t n = a.times.size();
  for (auto *c : {&a.times, &a.xs, &a.ys, &a.full_speed, &a.cum_distances}) {
    std::copy(c->begin(), c->end(), out);
    out += n;
  }
}

// GPMF: open a path (MEMFS/WORKERFS/NODERAWFS), read every GPS sample into a malloc'd buffer of
// 9 doubles per sample (span_a span_b lat lon alt full ground ts_ms dop); returns the count.
API uint32_t gpmf_read_gps(const char *path, double **out) {
  GPMFSource src(path);
  std::vector<double> v;
  src.Seek(0);
  while (!src.IsEnd()) {
    auto [a, b] = src.CurrentTimeSpan();
    src.ReadSamples([&](GPSSample s, uint32_t, uint32_t) {
      v.insert(v.end(), {a, b, s.lat, s.lon, s.altitude, s.full_speed, s.ground_speed,
                         double(s.timestamp_ms), s.dop});
    });
    src.Next();
  }
  *out = static_cast<double *>(malloc(v.size() * sizeof(double)));
  std::copy(v.begin(), v.end(), *out);
  return uint32_t(v.size() / 9);
}
