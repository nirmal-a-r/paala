# Paala (पाला) · Is tonight worth protecting the crop?

[Watch the Winter Hacks demo](https://youtu.be/eleQuKFBviE) · [Run the dashboard](../README.md#try-the-dashboard) · [Inspect the results](../backtest/results/RESULTS.md)

## The decision before dark

At 4 PM, Ramesh has a few hours to decide whether protecting his potatoes is worth a night’s work and the cost of running a pump. A district warning covers many hills and valleys. He needs an answer for one field in Nainital.

**Paala estimates overnight frost risk, then weighs the cost of acting.** Ramesh and both fields are illustrative.

## One night, two pump costs

Play **7 January 2026** in the valley. The forecast air temperature stays above freezing at **1.4°C**, but the estimated crop surface reaches **−2.7°C**. The risk score is **51 out of 100**.

Suppose damage could cost ₹10,000 and protection could prevent half of it. Applying a provisional weight of 0.281 to that ₹5,000 gives an estimated benefit of ₹1,405. Change only the pump cost in the [replay](../predictions/replay/2026-01-07/).

| Pump | Cost for one night | Estimated benefit after cost | Decision |
|---|---:|---:|---|
| Electric | ₹200 | +₹1,205 | Alert |
| Diesel | ₹1,500 | −₹95 | Stay quiet |

The score stays at 51. It is not a probability. The amounts are editable assumptions.

## What we built

- **Python risk engine.** We estimate surface cooling from hourly air temperature, wind, cloud and terrain. The [score](writeup_technical.md) reflects the depth and duration of cooling below a caution threshold.
- **Interactive dashboard.** Compare two fields 1.4 km apart, replay both temperature curves and rotate the terrain. The higher field starts colder that night and reaches an estimated −3.0°C. Elevation and cold-air pooling can pull in opposite directions.
- **Hindi alert preview.** Browser speech synthesis reads the summary on supported devices. Three follow-up topics use fixed answers, selectable by button or browser speech recognition. The transcript works without audio.

## Where AWS fits

[Terrain Tiles](../engine/terrain.py) on Amazon S3 let us compare each field with the surrounding kilometre. ESA WorldCover on AWS Open Data supplies cropland and water coverage. The 3D map uses geographic data. The scenic backgrounds are illustrations.

The [replay builder](../dashboard/build.py) checks its counts against the backtest and stops if they disagree. **AWS Lambda Powertools for Python** records the totals with Logger and emits CloudWatch-format metrics locally with Metrics. Run `python -m dashboard.build` to inspect both.

The [local server](../dashboard/serve.py) calls a [Lambda-style handler](../engine/aws.py). We did not deploy cloud services or scheduled messaging. Telegram, Polly, Transcribe, Bedrock and Strands remained plans.

## What the winter replay showed

We replayed archived ECMWF runs available before 4 PM for 90 nights across two fields in winter 2025–26. NASA Aqua MODIS gave us 128 usable observations. We excluded 52 missing ones. Eight showed ground temperatures at or below 0°C.

| Rule | Alerts | Freezes caught | Missed | False alarms |
|---|---:|---:|---:|---:|
| Forecast air low at or below 0°C | 1 | 1 of 8 | 7 | 0 |
| Paala with ₹200 protection | 5 | 4 of 8 | 4 | 1 |
| Paala with ₹1,500 protection | 4 | 3 of 8 | 5 | 1 |

On **6 January**, Paala stayed quiet at an estimated −0.8°C on the hillside. The satellite measured −1.6°C. A one-kilometre reading around 1:30 AM cannot establish dawn leaf temperature or crop damage.

The 2024–25 winter had no qualifying freezes for calibration. A [regional check](../notebooks/satellite_results.json) found a small improvement from terrain across 1,018 pixels, reducing RMSE from 1.863°C to 1.839°C. Our next test needs leaf sensors and growers’ actual costs.

## AI tools and credits

- **Tanay Darshan** used Anthropic Claude Code for the risk engine, backtest, satellite notebook and technical appendix.
- **Nirmal A R** used OpenAI ChatGPT and Codex for dashboard development, replay integration, testing, documentation and demo preparation. OpenAI image generation produced the scenic backgrounds. The video uses Microsoft Zira speech synthesis, screen captures and the project’s terrain renderer, assembled with FFmpeg.
- **Abhinav Reddy Billa** was assigned the voice-bot workstream. No separate bot implementation is included in this build. The Hindi preview is part of the dashboard.

Weather data comes from Open-Meteo, including ECMWF and GFS. NASA MODIS observations came through Microsoft Planetary Computer. See the [data sources](../README.md#data-sources), [validation design](../backtest/README.md) and [Manrope font licence](../dashboard/Manrope-LICENSE.txt).
