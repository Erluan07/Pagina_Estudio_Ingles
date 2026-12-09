#!/usr/bin/env python3
"""Genera la pronunciación del vocabulario: IPA (espeak-ng) + audio mp3 corto (Kokoro, voz US).

Lee las palabras de data/days/*.json (vocab.words) y escribe:
  - data/pron.json            {palabra: {"ipa": "...", "file": "audio/pron/<slug>.mp3"}}
  - audio/pron/<slug>.mp3     una voz estadounidense, a velocidad algo más lenta

Uso:  python3 tools/generate_pron.py [--force]
Requiere haber ejecutado tools/setup_tts.sh (modelo y voces en .tts-cache/).
El IPA lo produce espeak-ng (aproximado: puede diferir de un diccionario; úsalo como guía).
"""
import argparse, glob, json, os, re, subprocess, sys
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL = os.environ.get("KOKORO_MODEL", os.path.join(ROOT, ".tts-cache", "kokoro-q8.onnx"))
VOICES = os.environ.get("KOKORO_VOICES", os.path.join(ROOT, ".tts-cache", "voices.npz"))
VOICE, SPEED, SR = "af_heart", 0.9, 24000


def slug(word):
    return re.sub(r"[^a-z0-9]+", "-", word.lower()).strip("-")


def collect():
    words = {}
    for p in sorted(glob.glob(os.path.join(ROOT, "data", "days", "d*.json"))):
        for row in json.load(open(p, encoding="utf-8")).get("vocab", {}).get("words", []):
            words.setdefault(row[0], None)
    return list(words)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    from kokoro_onnx import Kokoro
    from kokoro_onnx.tokenizer import Tokenizer
    k, tok = Kokoro(MODEL, VOICES), Tokenizer()
    out_json = os.path.join(ROOT, "data", "pron.json")
    pron = json.load(open(out_json, encoding="utf-8")) if os.path.exists(out_json) else {}
    os.makedirs(os.path.join(ROOT, "audio", "pron"), exist_ok=True)
    words = collect()
    todo = [w for w in words if args.force or w not in pron or not os.path.exists(os.path.join(ROOT, pron[w]["file"]))]
    print(f"{len(words)} palabras; {len(todo)} por generar.")
    for i, w in enumerate(todo, 1):
        rel = f"audio/pron/{slug(w)}.mp3"
        samples, sr = k.create(w, voice=VOICE, speed=SPEED, lang="en-us")
        assert sr == SR
        audio = np.concatenate([np.zeros(int(SR * 0.08), dtype=np.float32), samples.astype(np.float32), np.zeros(int(SR * 0.1), dtype=np.float32)])
        audio = audio * (0.89 / (float(np.max(np.abs(audio))) or 1.0))
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-codec:a", "libmp3lame", "-b:a", "40k", os.path.join(ROOT, rel)], input=audio.tobytes(), check=True)
        pron[w] = {"ipa": tok.phonemize(w, "en-us"), "file": rel}
        if i % 25 == 0:
            print(f"  {i}/{len(todo)}", flush=True)
            json.dump(pron, open(out_json, "w", encoding="utf-8"), ensure_ascii=False, indent=0, sort_keys=True)
    json.dump(pron, open(out_json, "w", encoding="utf-8"), ensure_ascii=False, indent=0, sort_keys=True)
    print("Hecho.")


if __name__ == "__main__":
    sys.exit(main())
