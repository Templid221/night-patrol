# night-patrol

## Chrome gameplay benchmark

Use a local installation of Google Chrome and Node.js 24. From the project root, run the following commands to keep the benchmark dependencies outside the game folder.

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" puppeteer-core@26.3.0 three@0.128.0
NODE_PATH="$deps/node_modules" node tools/benchmark.mjs
```

The script runs the local game in headless Chrome with High graphics and light rain. It measures five seconds per scene after warmup, starting on a rooftop, then walking through a street and park, and finally driving. Traffic and collisions can affect how far the player travels. The output includes the GPU renderer, resolution, average FPS, frame time percentiles in milliseconds, and the number of intervals above 20 ms. Frame times use Chrome's animation frame timestamps. The five entries in `ms` measure average main-thread time spent on simulation, crowds, crime, other updates, and rendering commands.

Set `WIDTH=1920` for 1080p or `DURATION=10000` for ten seconds per scene. Set `PROFILE=drive` to sample JavaScript during the driving segment. Run FPS comparisons without profiling because sampling adds overhead.

For a 1080p thunderstorm stress test, run each command with the same dependencies. The park and chase run uses a four-star pursuit on foot. Flight starts above the skyline and flies forward at cruise speed. The benchmark moves the helicopter to the pickup spot and sets its altitude after boarding to skip the wait. These setup hooks only run in the intercepted benchmark page.

```sh
NODE_PATH="$deps/node_modules" WIDTH=1920 WEATHER=storm SCENES=park,chase node tools/benchmark.mjs
NODE_PATH="$deps/node_modules" WIDTH=1920 WEATHER=storm SCENES=flight node tools/benchmark.mjs
NODE_PATH="$deps/node_modules" WIDTH=1920 WEATHER=storm SCENES=street,drive node tools/benchmark.mjs
```

Use `SCENES` to choose a comma-separated subset. Put driving, pursuit or flight last and run those three in separate sessions. Check `rain` (1 in storms), `heat` (wanted stars), `cops` (visible police units with sirens) and `airspeed` (m/s) alongside FPS. For comparisons, use the same scene order, resolution and duration with other workloads idle. Short samples can vary with system load, traffic and lightning timing.

For a four-star pursuit while driving the Jokermobile, select `SCENES=car-chase`. This raises the wanted level after the normal vehicle boarding action and runs dispatch, vehicle collisions and pursuit AI normally. Use `DURATION=15000` for a longer comparison. The benchmark uses reverse and steering inputs after a traffic blockage, and reports vehicle travel in metres, seconds moving, moving-only FPS, and overall FPS. Collisions and recovery can still leave the car stationary for part of the run. The `batchedCars` count reports healthy nearby cars drawn through GPU instance batches.

Set `TARGET_FPS=59.9 MAX_SLOW_FRAMES=0` to fail the command when the 15-second sample misses the 60 Hz target or has a frame interval longer than 20 ms. Run the two driving scenes in separate Chrome sessions.
