"""Records the voice of the guided tour, once, with Gemini. Run it again after a change in guide.json:
uv run --with lameenc python checks/guide_voice.py"""

import io
import json
import sys
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import lameenc
from google.genai import types

sys.path.insert(0, str(Path(__file__).parents[1]))
from secondlook.ai import Gemini, Settings  # noqa: E402

SITE = Path(__file__).parents[2] / "frontend"
VOICE = types.SpeechConfig(voice_config=types.VoiceConfig(prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name="Kore")))


def record(gemini: Gemini, step: dict) -> str:
    said = gemini.client.models.generate_content(model="gemini-3.8-flash-tts", contents=f"Say this in a warm, friendly and clear voice, not too fast: {step['say']}",
                                                 config=types.GenerateContentConfig(response_modalities=["AUDIO"], speech_config=VOICE, http_options=types.HttpOptions(timeout=60_000)))
    with wave.open(io.BytesIO(said.candidates[0].content.parts[0].inline_data.data)) as sound:
        rate, samples = sound.getframerate(), sound.readframes(sound.getnframes())
    mp3 = lameenc.Encoder()
    mp3.set_bit_rate(56)
    mp3.set_in_sample_rate(rate)
    mp3.set_channels(1)
    (SITE / "public" / "guide" / f"{step['id']}.mp3").write_bytes(mp3.encode(samples) + mp3.flush())
    return f"{step['id']}: {len(samples) / 2 / rate:.1f} s"


if __name__ == "__main__":
    steps = [s for s in json.loads((SITE / "src" / "guide.json").read_text("utf-8")) if len(sys.argv) < 2 or s["id"] in sys.argv[1:]]
    (SITE / "public" / "guide").mkdir(exist_ok=True)
    gemini = Gemini(Settings())
    gemini.warm_up()
    with ThreadPoolExecutor(3) as pool:
        print(*pool.map(lambda s: record(gemini, s), steps), sep="\n")
