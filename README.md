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
