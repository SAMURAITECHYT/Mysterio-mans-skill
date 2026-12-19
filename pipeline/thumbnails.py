"""Measure moments of a finished video, so the best frames can be shortlisted for a thumbnail.
  python pipeline/thumbnails.py <video> <out.json> <yunet.onnx> [--samples 240]
Looks at up to --samples moments spread evenly over the whole video, each on a small copy of the picture, and writes
{"duration", "fps", "width", "height", "every", "frames": [{"t", "frame", "sharpness", "motion", "change", "brightness",
"contrast", "dark", "bright", "face"}, ...]}. Only things that can be measured:
  sharpness    variance of the Laplacian of the grey picture: fine detail raises it, blur and smear lower it
  motion       how far the picture is from the nearer of the frames two before and two after it, 0..1 of the full range.
               A transition or a fast move is far from both; the first frame after a cut is far from only one, so it is
               not taken for movement
  change       how far the picture, shrunk to 32x32, is from the moment measured before it, 0..1: a new scene is far
  brightness, contrast   the mean and the spread of the grey picture, 0..1
  dark, bright  the share of the picture that is nearly black, and nearly white
  face         the largest face, found with the pipeline's own detector and thresholds (YuNet, as pipeline/faces.py):
               {"area": its share of the frame, "box": [x, y, w, h] as 0..1 of the frame}, or null
`every` is the seconds between two moments. The score and the choice are made from these numbers in pipeline/thumbnails.mjs.
"""
import argparse, json, math, os, subprocess, sys
import cv2
import numpy as np

SIDE = 640        # the longer side of the small picture everything is measured on (the size pipeline/faces.py detects at)
NEAR = 2          # how many frames away the neighbours are that a moment's movement is measured against
MIN_STEP = 6      # never more than one moment every 6 frames: 5 a second at 30 fps


def probe(video):
    asked = 'stream=width,height,avg_frame_rate,r_frame_rate,nb_frames:format=duration'
    found = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', asked, '-of', 'json', video], text=True, capture_output=True)
    data = json.loads(found.stdout or '{}')
    stream = (data.get('streams') or [{}])[0]

    def rate(text):
        frames, _, per = (text or '0/1').partition('/')
        return float(frames) / float(per or 1) if float(per or 1) else 0.0

    fps = rate(stream.get('avg_frame_rate')) or rate(stream.get('r_frame_rate'))
    duration = float(data.get('format', {}).get('duration') or 0)
    counted = stream.get('nb_frames')
    total = int(counted) if str(counted or '').isdigit() else int(round(duration * fps))
    return int(stream.get('width') or 0), int(stream.get('height') or 0), fps, duration, total


def main():
    cli = argparse.ArgumentParser(description='Measure moments of a finished video for the thumbnail shortlist')
    cli.add_argument('video'); cli.add_argument('output'); cli.add_argument('model')
    cli.add_argument('--samples', type=int, default=240, help='the most moments to measure (default 240)')
    args = cli.parse_args()
    if not os.path.isfile(args.video): sys.exit(f'No video at {args.video}.')
    if not os.path.isfile(args.model): sys.exit(f'The face model is missing: {args.model}. Run: npm run setup')
    if not 1 <= args.samples <= 2000: sys.exit('--samples takes a number from 1 to 2000.')
    width, height, fps, duration, total = probe(args.video)
    if not (width and height and fps and total): sys.exit(f'{args.video} has no picture that can be read.')

    shrink = min(1.0, SIDE / max(width, height))
    w, h = max(2, 2 * round(width * shrink / 2)), max(2, 2 * round(height * shrink / 2))
    step = max(MIN_STEP, math.ceil(total / args.samples))
    # Three frames of every `step`: a moment, and the frames NEAR before and after it. One pass over the video, in order.
    pick = '+'.join(f'eq(mod(n\\,{step})\\,{offset})' for offset in (0, NEAR, 2 * NEAR))
    reader = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', args.video, '-an', '-vf', f'select={pick},scale={w}:{h}', '-fps_mode', 'passthrough',
                               '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], stdout=subprocess.PIPE)
    detector = cv2.FaceDetectorYN.create(args.model, '', (w, h), 0.6, 0.3, 50)
    size, frames, last, faces_seen = w * h * 3, [], None, 0
    grey = lambda raw: cv2.cvtColor(np.frombuffer(raw, np.uint8).reshape(h, w, 3), cv2.COLOR_BGR2GRAY)
    far = lambda a, b: float(cv2.absdiff(a, b).mean()) / 255
    group = 0
    while True:
        raw = [reader.stdout.read(size) for _ in range(3)]
        if len(raw[2]) < size: break                    # the video ended inside this group: it has no frame after it to compare with
        before, now, after = (grey(r) for r in raw)
        picture = np.frombuffer(raw[1], np.uint8).reshape(h, w, 3)
        small = cv2.resize(now, (32, 32), interpolation=cv2.INTER_AREA)
        _, found = detector.detect(picture)
        face = None
        if found is not None and len(found):
            x, y, fw, fh = (float(v) for v in max(found, key=lambda f: f[2] * f[3])[:4])
            x0, y0, x1, y1 = max(0.0, x), max(0.0, y), min(float(w), x + fw), min(float(h), y + fh)
            if x1 > x0 and y1 > y0:
                face = {'area': round((x1 - x0) * (y1 - y0) / (w * h), 4), 'box': [round(x0 / w, 4), round(y0 / h, 4), round((x1 - x0) / w, 4), round((y1 - y0) / h, 4)]}
                faces_seen += 1
        index = group * step + NEAR
        frames.append({
            't': round(index / fps, 3), 'frame': index,
            'sharpness': round(float(cv2.Laplacian(now, cv2.CV_64F).var()), 2),
            'motion': round(min(far(now, before), far(now, after)), 4),
            'change': round(far(small, last), 4) if last is not None else 0,
            'brightness': round(float(now.mean()) / 255, 4), 'contrast': round(float(now.std()) / 255, 4),
            'dark': round(float((now < 16).mean()), 4), 'bright': round(float((now > 239).mean()), 4),
            'face': face,
        })
        last, group = small, group + 1
    reader.stdout.close()
    if reader.wait() != 0 and not frames: sys.exit(f'ffmpeg could not read {args.video}.')
    if not frames: sys.exit(f'{args.video} is too short to measure: it has {total} frame(s).')
    with open(args.output, 'w') as f:
        json.dump({'duration': round(duration, 3), 'fps': round(fps, 3), 'width': width, 'height': height, 'every': round(step / fps, 3), 'frames': frames}, f)
    print(f'Measured {len(frames)} moments of the video, one every {step / fps:.2f} s; a face in {faces_seen} of them.')


if __name__ == '__main__':
    main()
