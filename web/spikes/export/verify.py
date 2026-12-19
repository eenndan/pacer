"""ffprobe checks on spike outputs. Usage: python3 verify.py <ffbin dir> <srcdir> <outdir> [T0] [DUR]"""
import json, subprocess, sys, os, hashlib, re
FB, SRC, OUT = sys.argv[1:4]
T0 = float(sys.argv[4]) if len(sys.argv) > 4 else 12.37
DUR = float(sys.argv[5]) if len(sys.argv) > 5 else 60.0
probe = lambda *a: json.loads(subprocess.run([f'{FB}/ffprobe', '-v', 'error', '-of', 'json', *a], capture_output=True, text=True).stdout or '{}')

def pkts(path, sel):
    r = probe('-select_streams', sel, '-show_packets', '-show_entries', 'packet=pts_time,dts_time,duration_time,size,flags,data_hash', '-show_data_hash', 'MD5', path)
    return r.get('packets', [])

def top_boxes(path):
    out, pos, size = [], 0, os.path.getsize(path)
    with open(path, 'rb') as f:
        while pos < size:
            f.seek(pos); h = f.read(16)
            n, t = int.from_bytes(h[:4], 'big'), h[4:8].decode('latin1')
            if n == 1: n = int.from_bytes(h[8:16], 'big')
            if n == 0: n = size - pos
            out.append(t); pos += n
    return out

src_audio = {}
for name in sorted(os.listdir(OUT)):
    if not name.endswith('.mp4'): continue
    p = os.path.join(OUT, name)
    srcname = next((s for s in ('h264_1080p60', 'h264_4k30', 'hevc_4k60') if s in name), 'h264_1080p60')
    s = probe('-show_streams', '-show_format', p)
    v = next(x for x in s['streams'] if x['codec_type'] == 'video')
    a = next((x for x in s['streams'] if x['codec_type'] == 'audio'), None)
    vp = pkts(p, 'v:0'); ap = pkts(p, 'a:0') if a else []
    fps = eval(v['r_frame_rate'])
    vpts = sorted(float(x['pts_time']) for x in vp)
    vend = vpts[-1] + 1 / fps
    rec = dict(file=name, codec=v['codec_name'], tag=v['codec_tag_string'], profile=v.get('profile'), size=f"{v['width']}x{v['height']}",
               fps=v['r_frame_rate'], frames=len(vp), keyframes=sum('K' in x['flags'] for x in vp),
               v_start=vpts[0], v_end=round(vend, 4), fmt_dur=float(s['format']['duration']),
               mbps=round(int(s['format']['size']) * 8 / float(s['format']['duration']) / 1e6, 2),
               boxes=top_boxes(p)[:6])
    rec['faststart'] = rec['boxes'].index('moov') < rec['boxes'].index('mdat') if 'mdat' in rec['boxes'] and 'moov' in rec['boxes'] else 'moof' in rec['boxes']
    if ap:
        a0 = float(ap[0]['pts_time']); a1 = float(ap[-1]['pts_time']) + float(ap[-1]['duration_time'])
        rec.update(a_codec=a['codec_name'], a_start=round(a0, 4), a_end=round(a1, 4),
                   sync_start_ms=round((a0 - vpts[0]) * 1000, 1), sync_end_ms=round((a1 - vend) * 1000, 1))
        if srcname not in src_audio: src_audio[srcname] = pkts(os.path.join(SRC, srcname + '.mp4'), 'a:0')
        sh = [x['data_hash'] for x in src_audio[srcname]]
        oh = [x['data_hash'] for x in ap]
        try:
            i = sh.index(oh[0]); rec['audio_bit_identical'] = sh[i:i + len(oh)] == oh
            rec['audio_src_first_pts'] = float(src_audio[srcname][i]['pts_time'])
        except ValueError:
            rec['audio_bit_identical'] = False
    print(json.dumps(rec))
