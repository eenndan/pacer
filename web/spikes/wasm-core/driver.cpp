// Spike (a) driver: the SAME source compiled native (clang) and to wasm32 (emcc), run on the
// SAME inputs, writes every output double as raw little-endian bytes in the record format of
// export_fixtures.py (tag[8] u32 idx u32 n f64[n]), so compare.py can diff it bit for bit
// against the other build and against the Python bindings.
//
//   driver laps  IN OUT            the lap-timing path (Laps) for each config in IN
//   driver gpmf  OUT CH1 [CH2...]  the real gps-source loader (GPMFSource + SequentialGPSSource)
//   driver bench IN REPEATS        time AddPoint+SetCoordinateSystem+Update(+columns) per run
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

#include <pacer/gps-source/gps-source.hpp>
#include <pacer/laps/laps.hpp>

using namespace pacer;

namespace {

struct Input {
  std::vector<PointInTime<GPSSample>> pts;
  double origin[3];
  std::vector<Sectors> configs;
};

template <class T> T rd(FILE *f) {
  T v;
  if (fread(&v, sizeof v, 1, f) != 1) {
    fprintf(stderr, "short read\n");
    exit(2);
  }
  return v;
}

Segment rdseg(FILE *f) {
  double a = rd<double>(f), b = rd<double>(f), c = rd<double>(f), d = rd<double>(f);
  return Segment{.first = {a, b}, .second = {c, d}};
}

Input Load(const char *path) {
  FILE *f = fopen(path, "rb");
  if (!f) {
    perror(path);
    exit(2);
  }
  char magic[8];
  fread(magic, 1, 8, f);
  if (memcmp(magic, "PACERIN1", 8) != 0) {
    fprintf(stderr, "bad magic\n");
    exit(2);
  }
  Input in;
  uint32_t n = rd<uint32_t>(f);
  in.pts.reserve(n);
  for (uint32_t i = 0; i < n; ++i) {
    GPSSample s{};
    s.lat = rd<double>(f);
    s.lon = rd<double>(f);
    s.altitude = rd<double>(f);
    s.full_speed = rd<double>(f);
    s.ground_speed = rd<double>(f);
    s.timestamp_ms = rd<int64_t>(f);
    s.dop = rd<double>(f);
    s.fix = rd<int32_t>(f);
    double t = rd<double>(f);
    in.pts.push_back({s, t});
  }
  for (double &o : in.origin)
    o = rd<double>(f);
  uint32_t nc = rd<uint32_t>(f);
  for (uint32_t c = 0; c < nc; ++c) {
    Sectors s;
    s.start_line = rdseg(f);
    uint32_t ns = rd<uint32_t>(f);
    for (uint32_t k = 0; k < ns; ++k)
      s.sector_lines.push_back(rdseg(f));
    in.configs.push_back(s);
  }
  fclose(f);
  return in;
}

struct Out {
  FILE *f;
  explicit Out(const char *path) : f(fopen(path, "wbx")) {
    if (!f) {
      perror(path);
      exit(2);
    }
  }
  ~Out() { fclose(f); }
  void rec(const char *tag, uint32_t idx, const std::vector<double> &v) {
    char t[8] = {};
    strncpy(t, tag, 8);
    fwrite(t, 1, 8, f);
    uint32_t n = static_cast<uint32_t>(v.size());
    fwrite(&idx, 4, 1, f);
    fwrite(&n, 4, 1, f);
    fwrite(v.data(), 8, v.size(), f);
  }
};

std::vector<double> Cols(const LapArrays &a) {
  std::vector<double> v;
  for (auto *c : {&a.times, &a.xs, &a.ys, &a.full_speed, &a.cum_distances})
    v.insert(v.end(), c->begin(), c->end());
  return v;
}

Laps Build(const Input &in, const Sectors &cfg) {
  Laps laps;
  for (const auto &p : in.pts)
    laps.AddPoint(p.point, p.time);
  GPSSample o{};
  o.lat = in.origin[0];
  o.lon = in.origin[1];
  o.altitude = in.origin[2];
  laps.SetCoordinateSystem(CoordinateSystem(o));
  laps.sectors = cfg;
  laps.Update();
  return laps;
}

void DumpLaps(Out &out, const Laps &laps, uint32_t cfg) {
  size_t n = laps.LapsCount();
  out.rec("count", cfg,
          {double(n), double(laps.RecordedSectors()), double(laps.PointCount())});
  for (size_t i = 0; i < n; ++i) {
    out.rec("lap", i,
            {laps.LapTime(i), laps.StartTimestamp(i), laps.LapEntrySpeed(i),
             laps.GetLapDistance(i), double(laps.SampleCount(i))});
    out.rec("lapcols", i, Cols(laps.LapColumns(i)));
  }
  for (size_t k = 0; k < laps.RecordedSectors(); ++k)
    out.rec("sector", k,
            {laps.SectorTime(k), laps.SectorStartTimestamp(k), laps.SectorEntrySpeed(k)});
  out.rec("track", cfg, Cols(laps.TrackColumns()));
  auto [mn, mx] = laps.MinMax();
  out.rec("minmax", cfg, {mn.x, mn.y, mx.x, mx.y});
  Segment p = laps.PickRandomStart();
  out.rec("pick", cfg, {p.first.x, p.first.y, p.second.x, p.second.y});
}

int RunLaps(const char *in_path, const char *out_path) {
  Input in = Load(in_path);
  Out out(out_path);
  for (uint32_t c = 0; c < in.configs.size(); ++c) {
    Laps laps = Build(in, in.configs[c]);
    DumpLaps(out, laps, c);
  }
  return 0;
}

int RunGpmf(const char *out_path, int nch, char **chapters) {
  Out out(out_path);
  std::vector<std::unique_ptr<RawGPSSource>> keep;
  std::vector<GPMFSource *> srcs;
  for (int i = 0; i < nch; ++i) {
    auto s = std::make_unique<GPMFSource>(chapters[i]);
    srcs.push_back(s.get());
    keep.push_back(std::move(s));
  }
  RawGPSSource *head = srcs[0];
  for (size_t i = 1; i < srcs.size(); ++i) {
    auto s = std::make_unique<SequentialGPSSource>(head, srcs[i]);
    head = s.get();
    keep.push_back(std::move(s));
  }
  std::vector<double> dur;
  for (auto *s : srcs) {
    dur.push_back(s->GetVideoDuration());
    dur.push_back(s->GetTotalDuration());
  }
  out.rec("dur", 0, dur);
  head->Seek(0);
  uint32_t k = 0;
  while (!head->IsEnd()) {
    auto [a, b] = head->CurrentTimeSpan();
    std::vector<double> v{a, b};
    head->ReadSamples([&](GPSSample s, uint32_t i, uint32_t n) {
      v.insert(v.end(), {s.lat, s.lon, s.altitude, s.full_speed, s.ground_speed,
                         double(s.timestamp_ms), s.dop, double(s.fix), double(i), double(n)});
    });
    out.rec("payload", k++, v);
    head->Next();
  }
  auto imu = [&](const char *tag, const ImuArrays &c, bool w) {
    std::vector<double> v(c.times);
    if (w)
      v.insert(v.end(), c.ws.begin(), c.ws.end());
    for (auto *col : {&c.xs, &c.ys, &c.zs})
      v.insert(v.end(), col->begin(), col->end());
    out.rec(tag, 0, v);
  };
  imu("accl", head->ReadAcclColumns(), false);
  imu("gyro", head->ReadGyroColumns(), false);
  imu("grav", head->ReadGravColumns(), false);
  imu("cori", head->ReadCoriColumns(), true);
  return 0;
}

int RunBench(const char *in_path, int repeats) {
  Input in = Load(in_path);
  using clk = std::chrono::steady_clock;
  double best_seg = 1e30, best_all = 1e30, sink = 0;
  for (int r = 0; r < repeats; ++r) {
    auto t0 = clk::now();
    Laps laps = Build(in, in.configs[0]); // AddPoint + SetCS (odometer) + Update (segment)
    auto t1 = clk::now();
    for (size_t i = 0; i < laps.LapsCount(); ++i) {
      auto c = laps.LapColumns(i); // per-lap columns, as the studio reads every lap
      sink += c.cum_distances.empty() ? 0 : c.cum_distances.back();
    }
    auto tc = laps.TrackColumns();
    sink += tc.xs.empty() ? 0 : tc.xs.back();
    auto t2 = clk::now();
    best_seg = std::min(best_seg, std::chrono::duration<double, std::milli>(t1 - t0).count());
    best_all = std::min(best_all, std::chrono::duration<double, std::milli>(t2 - t0).count());
    if (r == 0)
      printf("points=%zu laps=%zu sectors=%zu\n", laps.PointCount(), laps.LapsCount(),
             laps.RecordedSectors());
  }
  printf("build+segment best %.3f ms; +all columns best %.3f ms (sink %g)\n", best_seg, best_all,
         sink);
  return 0;
}

} // namespace

int main(int argc, char **argv) {
  if (argc >= 4 && !strcmp(argv[1], "laps"))
    return RunLaps(argv[2], argv[3]);
  if (argc >= 4 && !strcmp(argv[1], "gpmf"))
    return RunGpmf(argv[2], argc - 3, argv + 3);
  if (argc >= 4 && !strcmp(argv[1], "bench"))
    return RunBench(argv[2], atoi(argv[3]));
  fprintf(stderr, "usage: driver laps IN OUT | gpmf OUT CH... | bench IN REPEATS\n");
  return 2;
}
