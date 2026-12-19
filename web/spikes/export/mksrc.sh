set -e
F=/Users/daniil/Developer/pacer/.pixi/envs/default/bin/ffmpeg
FONT=/System/Library/Fonts/Supplemental/Arial.ttf
D=$1
mk() {
  "$F" -hide_banner -loglevel error -f lavfi -i "testsrc2=s=$2:r=$3:d=90,noise=alls=12:allf=t,drawtext=fontfile=${FONT}:text='%{n}':fontsize=120:fontcolor=white:box=1:boxcolor=black:x=40:y=40" \
    -f lavfi -i "sine=f=440:sample_rate=48000:d=90" -filter_complex "[1:a]aformat=channel_layouts=stereo[a]" -map 0:v -map "[a]" \
    -c:v $4 -b:v $6 -g $3 -pix_fmt yuv420p -tag:v $5 -c:a aac -b:a 192k -ar 48000 -ac 2 "$D/$1.mp4"
}
mk h264_1080p60 1920x1080 60 h264_videotoolbox avc1 45M
mk h264_4k30 3840x2160 30 h264_videotoolbox avc1 60M
mk hevc_4k60 3840x2160 60 hevc_videotoolbox hvc1 80M
echo done
