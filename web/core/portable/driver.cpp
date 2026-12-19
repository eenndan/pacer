// The native half of the portable gate (WEB-25, WEB-PLAN §3.3 part 1): drive
// web/core/api.cpp's C ABI — the same sources core.wasm is built from, linked
// natively by build.sh — through the call sequence check.mjs replays on
// core.wasm, and write every output double.
//
//   driver IN.f64 OUT.f64
//
// IN (little-endian float64s, written by check.mjs): ncases, then per case
//   n, lat[n], lon[n], alt[n], full_speed[n], t[n], origin[3], nruns,
//   per run: nsec, start[4], sectors[4 * nsec].
// OUT: the doubles of run() below, in order. KEEP IT IN STEP WITH replay() IN
// check.mjs: the two are the same program, one per target.
#include <cstdint>
#include <cstdio>
#include <vector>

extern "C" {
void *pc_laps_new();
void pc_laps_free(void *);
void pc_laps_set_points(void *, const double *, const double *, const double *,
                        const double *, const double *, const double *,
                        const double *, uint32_t);
void pc_laps_set_origin(void *, double, double, double);
void pc_laps_min_max(const void *, double *);
uint32_t pc_laps_set_lines(void *, const double *, const double *, uint32_t);
void pc_laps_pick_random_start(const void *, double *);
uint32_t pc_laps_point_count(const void *);
uint32_t pc_laps_sample_count(const void *, uint32_t);
void pc_lap_info(const void *, uint32_t, double *);
void pc_lap_columns(const void *, uint32_t, double *);
void pc_track_columns(const void *, double *);
uint32_t pc_sectors_recorded(const void *);
void pc_sector_info(const void *, uint32_t, double *);
void pc_cs_local(double, double, double, const double *, const double *,
                 const double *, uint32_t, double *, double *, double *);
void pc_cs_global(double, double, double, const double *, const double *,
                  const double *, uint32_t, double *, double *, double *);
double pc_segment_ratio(const double *, double, double, double, double);
}

int main(int argc, char **argv) {
  if (argc != 3) {
    std::fprintf(stderr, "usage: driver IN.f64 OUT.f64\n");
    return 2;
  }
  std::vector<double> in;
  {
    FILE *f = std::fopen(argv[1], "rb");
    if (!f)
      return 2;
    double d;
    while (std::fread(&d, 8, 1, f) == 1)
      in.push_back(d);
    std::fclose(f);
  }
  std::vector<double> out;
  auto emit = [&](const double *p, size_t k) {
    out.insert(out.end(), p, p + k);
  };
  size_t at = 0;
  auto take = [&](size_t k) {
    const double *p = in.data() + at;
    at += k;
    return p;
  };
  const auto ncases = uint32_t(*take(1));
  for (uint32_t c = 0; c < ncases; ++c) {
    const auto n = uint32_t(*take(1));
    const double *lat = take(n), *lon = take(n), *alt = take(n), *fs = take(n),
                 *t = take(n);
    const double *o = take(3);
    const auto nruns = uint32_t(*take(1));
    void *l = pc_laps_new();
    pc_laps_set_points(l, lat, lon, alt, fs, nullptr, nullptr, t, n);
    pc_laps_set_origin(l, o[0], o[1], o[2]);
    double buf[8];
    pc_laps_min_max(l, buf);
    emit(buf, 4);
    for (uint32_t r = 0; r < nruns; ++r) {
      const auto nsec = uint32_t(*take(1));
      const double *start = take(4), *sec = take(4 * nsec);
      const uint32_t m =
          pc_laps_set_lines(l, start, nsec ? sec : nullptr, nsec);
      out.push_back(m);
      for (uint32_t i = 0; i < m; ++i) {
        pc_lap_info(l, i, buf);
        emit(buf, 7);
        const uint32_t sc = pc_laps_sample_count(l, i);
        out.push_back(sc);
        std::vector<double> cols(5 * size_t(sc));
        pc_lap_columns(l, i, cols.data());
        emit(cols.data(), cols.size());
      }
      const uint32_t ns = pc_sectors_recorded(l);
      out.push_back(ns);
      for (uint32_t k = 0; k < ns; ++k) {
        pc_sector_info(l, k, buf);
        emit(buf, 3);
      }
      const uint32_t pc = pc_laps_point_count(l);
      out.push_back(pc);
      std::vector<double> tc(5 * size_t(pc));
      pc_track_columns(l, tc.data());
      emit(tc.data(), tc.size());
      pc_laps_pick_random_start(l, buf);
      emit(buf, 4);
      // every chord of the local track against the start line
      const double *xs = tc.data() + pc, *ys = tc.data() + 2 * size_t(pc);
      for (uint32_t i = 0; i + 1 < pc; ++i)
        out.push_back(
            pc_segment_ratio(start, xs[i], ys[i], xs[i + 1], ys[i + 1]));
    }
    pc_laps_free(l);
    std::vector<double> x(n), y(n), z(n), la(n), lo(n), al(n);
    pc_cs_local(o[0], o[1], o[2], lat, lon, alt, n, x.data(), y.data(),
                z.data());
    emit(x.data(), n);
    emit(y.data(), n);
    emit(z.data(), n);
    pc_cs_global(o[0], o[1], o[2], x.data(), y.data(), z.data(), n, la.data(),
                 lo.data(), al.data());
    emit(la.data(), n);
    emit(lo.data(), n);
    emit(al.data(), n);
  }
  if (at != in.size()) {
    std::fprintf(stderr, "driver: read %zu of %zu input doubles\n", at,
                 in.size());
    return 2;
  }
  FILE *f = std::fopen(argv[2], "wb");
  if (!f || std::fwrite(out.data(), 8, out.size(), f) != out.size())
    return 2;
  std::fclose(f);
  return 0;
}
