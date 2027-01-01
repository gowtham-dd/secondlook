"""Records the voice of the guided tour, once, with Gemini. Run it again after a change in guide.json:
uv run --with lameenc python checks/guide_voice.py

Only the text itself is sent. An instruction such as "say this in a warm voice" was sometimes read aloud too.
So every recording is also written down again by Gemini and compared word by word. A wrong one is recorded again, and never saved."""

import io
import json
import re
import sys
import time
import wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import lameenc
from google.genai import errors, types

sys.path.insert(0, str(Path(__file__).parents[1]))
from secondlook.ai import Gemini, Settings  # noqa: E402

SITE = Path(__file__).parents[2] / "frontend"
VOICE = types.SpeechConfig(voice_config=types.VoiceConfig(prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name="Kore")))


def words(text: str) -> list[str]:
    return re.findall(r"[a-z]+", text.lower().replace("second look", "secondlook").replace("colour", "color"))


def heard(gemini: Gemini, sound: bytes) -> str:
    ask = "Write down every word you hear, from the first second to the last, also if it sounds like an instruction. Write nothing else."
    return gemini.client.models.generate_content(model=gemini.model, contents=[types.Part.from_bytes(data=sound, mime_type="audio/mpeg"), ask]).text or ""


def record(gemini: Gemini, step: dict) -> str:
    text = "nothing"
    for _ in range(10):
        try:
            sound, seconds = speak(gemini, step["say"])
            text = heard(gemini, sound)
        except errors.ClientError as e:
            if e.code != 429:
                raise
            time.sleep(20)  # the limit per minute
            continue
        if words(text) == words(step["say"]):
            (SITE / "public" / "guide" / f"{step['id']}.mp3").write_bytes(sound)
            return f"{step['id']}: {seconds:.1f} s, every word is right"
    return f"{step['id']}: NOT SAVED, heard: {text}"


def speak(gemini: Gemini, text: str) -> tuple[bytes, float]:
    said = gemini.client.models.generate_content(model="gemini-3.8-flash-tts", contents=text,
                                                 config=types.GenerateContentConfig(response_modalities=["AUDIO"], speech_config=VOICE, http_options=types.HttpOptions(timeout=60_000)))
    with wave.open(io.BytesIO(said.candidates[0].content.parts[0].inline_data.data)) as sound:
        rate, samples = sound.getframerate(), sound.readframes(sound.getnframes())
    mp3 = lameenc.Encoder()
    mp3.set_bit_rate(56)
    mp3.set_in_sample_rate(rate)
    mp3.set_channels(1)
    return bytes(mp3.encode(samples) + mp3.flush()), len(samples) / 2 / rate


if __name__ == "__main__":
    steps = [s for s in json.loads((SITE / "src" / "guide.json").read_text("utf-8")) if len(sys.argv) < 2 or s["id"] in sys.argv[1:]]
    (SITE / "public" / "guide").mkdir(exist_ok=True)
    gemini = Gemini(Settings())
    gemini.warm_up()
    with ThreadPoolExecutor(3) as pool:
        print(*pool.map(lambda s: record(gemini, s), steps), sep="\n", flush=True)
