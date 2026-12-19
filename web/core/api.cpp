// The C ABI of the web core (WEB-11): pacer/laps + pacer/geometry +
// pacer/datatypes, compiled UNCHANGED to WebAssembly by build.sh.
// web/src/core/index.ts is the only caller; it bounds-checks every argument
// first, because this module is built without wasm exceptions: a
// std::out_of_range thrown by the core aborts the instance instead of reaching
// JavaScript.
//
// Units, as in the core: lat/lon degrees, altitude metres, speeds m/s, times
// seconds on whatever clock the caller feeds (the desktop feeds the GPS9
// true-clock axis, studio/load.py), x/y LOCAL metres in the coordinate system
// set by pc_laps_set_origin. Timing lines are given in local metres; the core
// maps them to lon/lat itself and runs the crossing test there (laps.cpp).
//
// Every array is a caller-allocated block of doubles in this module's memory
// (pc_alloc / pc_free, or malloc / free).
#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <optional>
#include <span>
#include <utility>
#include <vector>

// The lap chunks' raw-point indices (LapChunk::start_index / finish_index) are
// private to Laps and the desktop bindings never read them; the web contract
// wants them (Lap.startIdx/endIdx). The core is compiled with zero source
// changes, so this one translation unit opens the class instead: every standard
// header the core headers use is included above, so only pacer's own
// declarations see the define. Layout is unaffected (access specifiers do not
// change it here).
#define private public
#include <pacer/datatypes/datatypes.hpp>
#include <pacer/geometry/geometry.hpp>
#include <pacer/laps/laps.hpp>
#undef private

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define API extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define API extern "C"
#endif

using namespace pacer;

namespace {
Segment Seg(const double *q) { return Segment{{q[0], q[1]}, {q[2], q[3]}}; }
void Out(const Segment &s, double *out) {
  out[0] = s.first.x;
  out[1] = s.first.y;
  out[2] = s.second.x;
  out[3] = s.second.y;
}
CoordinateSystem Cs(double lat, double lon, double alt) {
  GPSSample o{};
  o.lat = lat;
  o.lon = lon;
  o.altitude = alt;
  return CoordinateSystem(o);
}
} // namespace

API void *pc_alloc(uint32_t bytes) { return std::malloc(bytes); }
API void pc_free(void *p) { std::free(p); }
// Bumped on any ABI change; index.ts refuses a core.wasm it does not know.
API uint32_t pc_abi_version() { return 1; }

API Laps *pc_laps_new() { return new Laps(); }
API void pc_laps_free(Laps *l) { delete l; }

// Replace the trace: n fixes as parallel columns. `ts_ms` (the fix's
// whole-millisecond timestamp) and `ground` are carried but feed no geometry;
// may be null (0 is stored). dop/fix keep their "unknown" sentinels: nothing in
// the core reads them.
API void pc_laps_set_points(Laps *l, const double *lat, const double *lon,
                            const double *alt, const double *full_speed,
                            const double *ground, const double *ts_ms,
                            const double *t, uint32_t n) {
  l->ClearPoints();
  for (uint32_t i = 0; i < n; ++i) {
    GPSSample s{};
    s.lat = lat[i];
    s.lon = lon[i];
    s.altitude = alt[i];
    s.full_speed = full_speed[i];
    s.ground_speed = ground ? ground[i] : full_speed[i];
    s.timestamp_ms = ts_ms ? int64_t(ts_ms[i]) : 0;
    l->AddPoint(s, t[i]);
  }
}

// Laps::SetCoordinateSystem(CoordinateSystem(GPSSample{lat, lon, alt})). The
// desktop centres it on the min/max box of the trace with altitude 0 (load.py):
// see pc_laps_min_max.
API void pc_laps_set_origin(Laps *l, double lat, double lon, double alt) {
  l->SetCoordinateSystem(Cs(lat, lon, alt));
}

// out[4] = lon_min, lat_min, lon_max, lat_max over the raw fixes (Laps::MinMax:
// Point x = lon).
API void pc_laps_min_max(const Laps *l, double *out) {
  auto [lo, hi] = l->MinMax();
  out[0] = lo.x;
  out[1] = lo.y;
  out[2] = hi.x;
  out[3] = hi.y;
}

// laps.sectors = Sectors(start_line, sector_lines); laps.update(). `start` is 4
// doubles (x1 y1 x2 y2, local metres), `sectors` 4*n_sectors (may be null when
// n_sectors is 0). Returns the lap count.
API uint32_t pc_laps_set_lines(Laps *l, const double *start,
                               const double *sectors, uint32_t n_sectors) {
  Sectors s;
  s.start_line = Seg(start);
  for (uint32_t k = 0; k < n_sectors; ++k)
    s.sector_lines.push_back(Seg(sectors + 4 * k));
  l->sectors = std::move(s);
  l->Update();
  return uint32_t(l->LapsCount());
}

// Laps::PickRandomStart into out[4] (local metres; all zero when no line is
// definable).
API void pc_laps_pick_random_start(const Laps *l, double *out) {
  Out(l->PickRandomStart(), out);
}

API uint32_t pc_laps_point_count(const Laps *l) {
  return uint32_t(l->PointCount());
}
API uint32_t pc_laps_count(const Laps *l) { return uint32_t(l->LapsCount()); }
API uint32_t pc_laps_sample_count(const Laps *l, uint32_t i) {
  return uint32_t(l->SampleCount(i));
}

// One lap (i < pc_laps_count, checked by the caller) into out[7]:
//   0 start_t   the interpolated start crossing's time (== StartTimestamp)
//   1 end_t     the finish crossing's time (the next lap's start; the last
//   lap's is its start) 2 lap_time  end_t - start_t (== LapTime) 3 distance
//   metres (== GetLapDistance) 4 entry     m/s at the start crossing (==
//   LapEntrySpeed) 5 start_idx the first raw fix after the start crossing 6
//   end_idx   the first raw fix after the finish crossing: the lap's raw fixes
//   are
//               [start_idx, end_idx), and sample_count == end_idx - start_idx +
//               2
API void pc_lap_info(const Laps *l, uint32_t i, double *out) {
  const auto &c = l->lap_chunks_[i];
  out[0] = c.start.time;
  out[1] = c.finish.time;
  out[2] = l->LapTime(i);
  out[3] = l->GetLapDistance(i);
  out[4] = l->LapEntrySpeed(i);
  out[5] = double(c.start_index);
  out[6] = double(c.finish_index);
}

namespace {
void Columns(const LapArrays &a, double *out) {
  const size_t n = a.times.size();
  for (auto *c : {&a.times, &a.xs, &a.ys, &a.full_speed, &a.cum_distances}) {
    std::copy(c->begin(), c->end(), out);
    out += n;
  }
}
} // namespace

// Laps::LapColumns(i) into out[5 * sample_count]: times | xs | ys | full_speed
// | cum_distances.
API void pc_lap_columns(const Laps *l, uint32_t i, double *out) {
  Columns(l->LapColumns(i), out);
}
// Laps::TrackColumns() into out[5 * point_count], same column order (cum =
// whole-trace odometer).
API void pc_track_columns(const Laps *l, double *out) {
  Columns(l->TrackColumns(), out);
}

// The raw geometric sector crossings (NOT the desktop's per-lap splits, which
// project the lines by distance in Python: session.py lap_sector_splits).
// out[3] = time, start_t, entry speed.
API uint32_t pc_sectors_recorded(const Laps *l) {
  return uint32_t(l->RecordedSectors());
}
API void pc_sector_info(const Laps *l, uint32_t k, double *out) {
  out[0] = l->SectorTime(k);
  out[1] = l->SectorStartTimestamp(k);
  out[2] = l->SectorEntrySpeed(k);
}

// CoordinateSystem(origin).Local(GPSSample{lat, lon, alt}) for n fixes ->
// out_x, out_y, out_z. `alt` may be null (0). out_z may be null.
API void pc_cs_local(double lat0, double lon0, double alt0, const double *lat,
                     const double *lon, const double *alt, uint32_t n,
                     double *out_x, double *out_y, double *out_z) {
  const CoordinateSystem cs = Cs(lat0, lon0, alt0);
  for (uint32_t i = 0; i < n; ++i) {
    GPSSample s{};
    s.lat = lat[i];
    s.lon = lon[i];
    s.altitude = alt ? alt[i] : 0.0;
    Vec3f v = cs.Local(s);
    out_x[i] = v.x;
    out_y[i] = v.y;
    if (out_z)
      out_z[i] = v.z;
  }
}

// CoordinateSystem(origin).Global(Vec3f{x, y, z}) for n points -> lat, lon,
// alt. `z` may be null (0, as session.py's cs.global_(Vec3f(x, y, 0))); out_alt
// may be null.
API void pc_cs_global(double lat0, double lon0, double alt0, const double *x,
                      const double *y, const double *z, uint32_t n,
                      double *out_lat, double *out_lon, double *out_alt) {
  const CoordinateSystem cs = Cs(lat0, lon0, alt0);
  for (uint32_t i = 0; i < n; ++i) {
    GPSSample g = cs.Global(Vec3f{x[i], y[i], z ? z[i] : 0.0});
    out_lat[i] = g.lat;
    out_lon[i] = g.lon;
    if (out_alt)
      out_alt[i] = g.altitude;
  }
}

// Segment::IntersectionRatio: the fraction along (fx,fy)->(sx,sy) at which it
// properly crosses the segment `seg` (4 doubles), or -1 when it does not (a
// real ratio is in [0, 1]).
API double pc_segment_ratio(const double *seg, double fx, double fy, double sx,
                            double sy) {
  std::optional<double> r =
      Seg(seg).IntersectionRatio(Point{fx, fy}, Point{sx, sy});
  return r ? *r : -1.0;
}
