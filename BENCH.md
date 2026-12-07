# Bench and sandbox: from your file to the room

Three things, all in this repo: the sandbox, the bench, and the collector that carries your merged file into the room. Replace `NN` with your group number (3, or 03 both work).

## 1. The sandbox: write your piece with no board

The sandbox shows your piece alone at its station, in the same dark room and the same light as the real room. You edit a file on your own laptop and watch it change. You need no clone and no server.

1. Open `sandbox.html?g=NN` on the site (for example `https://flyinthelyceum.github.io/metavation-commons/sandbox.html?g=3`). Use Chrome.
2. Press **Download the starter file**. It is `output.js`, a box that grows with your number. Or use your own `output.js`.
3. Press **Open your file** and pick that file. The page says "Your file: output.js, loaded" and the time. You can also drop the file onto the page.
4. Edit the file in your editor and save. The piece changes within a second or two. No click.
5. Move the slider, 0 to 1, to feed your piece a number. **Breathe** plays the made-up signal the room uses when no board is on. It stops when you touch the slider.
6. **Back to the repo's copy** shows the file that is saved in the repo instead.

Your file stays on your laptop. Nothing is uploaded.

- Drag the room to turn it. The four corner marks are your 12 by 12 foot space.
- Your file gets `THREE` from the arguments of `make`. It must not have an `import` line.
- Chrome notices your save within a second or two. In Safari, Firefox or on a phone, pick the file again after each save.

**When your file has a mistake** a red panel shows the message, the line in your file and the lines around it. Fix the file and save it. It reloads itself. A typing mistake the browser cannot run at all (a missing bracket) gives no line: press F12 (on a Mac: Option+Command+J) to open the Console, and it names the line. A change to `group.json` needs a page reload.

This is only your picture of the piece. To put it in the room, merge it into your repo's `main` branch. Section 4 says what happens next.

If you prefer to work from a copy of the repo, run `python3 -m http.server` in its folder and open `http://localhost:8000/sandbox.html?g=NN`.

## 2. The bench: board to room

Open `bench.html?g=NN` in **Chrome on the laptop that the board is plugged into**. Safari, Firefox and phones cannot read a board; the page says so and still gives you a slider.

1. Type your **group key** in the box at the bottom (your teacher gives it to you; the page remembers it on that laptop). Without it nothing is sent.
2. Close the Arduino Serial Monitor if it is open. Only one program can use the cable.
3. Press **Connect** and pick the board's port.
4. Look at the **Reading** box. It shows the raw number from your board.
5. Set the range. Put the sensor where you want 0 and press **This is 0**. Put it where you want 1 and press **This is 1**. Or type the two numbers. **Flip** turns the value upside down.
6. Watch **Value, 0 to 1**. That is what the room gets.

Keep one bench tab open per group. Close the others.

### What `name number` means

Your board prints lines like this, one per reading, at speed 115200 (the number in `Serial.begin`):

```
cm 23.6
```

A name, a space, a number. The name is the first word (`cm`, `motion`, `vol`). Your board may print several names; the page lists each name it sees, and you pick which one drives your piece. A line that is not a name and a number (`hello`, `23.6` alone, `cm 23.6 ok`) is ignored. `cm: 23.6` and `cm=23.6` also work. In Arduino code: `Serial.begin(115200); Serial.print("cm "); Serial.println(distance);`

### No board

Press **No board (slider)**. The slider goes to the room the way a board's reading does. Use it to check the path before you plug in anything.

### When the page says offline

- **Relay: offline, trying again.** The page cannot reach the relay (the small server that carries your number to the room). It tries two addresses and keeps trying. Check the laptop's wifi. If the school network blocks both, tell your teacher.
- **Relay: refused your key.** The key is wrong. Retype it.
- **Board: connected, no reading.** The page is open but has heard nothing with your name for 3 seconds. Check the reading name, the cable, and that your sketch prints `name number` at 115200. Nothing is sent until readings return.
- In the room, a piece whose number is more than 5 seconds old goes quiet and dim ("asleep"). That is what offline looks like there.
- Keep the bench tab in front. A tab left in the background sends slowly, and the room may show your group asleep.

To see the room with live numbers: `index.html?source=relay&url=wss://relay.aaand.space/room/ic`.

## 3. A camera in place of a board

A camera piece has no cable. A web page reads the camera, works out one number, and hands it to the bench page one line at a time, the way a board prints a line. The bench page does everything after that exactly as it does for a board: the key, the range, the room.

Your repo has a working example at `board/camera.html`. It is one file. Read it top to bottom before you change it.

1. In VS Code's terminal, in your repo's folder, start a small web server on your own laptop:

   ```
   python3 -m http.server 8000 --bind 127.0.0.1
   ```

   Check: the terminal reads `Serving HTTP on 127.0.0.1 port 8000`. Leave it running.

2. In Chrome, open `http://localhost:8000/board/camera.html`. Allow the camera when Chrome asks.

   Check: you see yourself, and under the picture a line like `mouth 0.004` that changes when you move.

3. The right half of the page is the bench page. Type your **group key** in the box near the top of it.

   Check: it reads **Relay connected** and **Camera page sending readings**.

4. Set the range the way a board group does. Hold the resting pose and press **This is 0**. Do the full move and press **This is 1**. If pressing a button spoils the pose, read the two numbers under the picture and type them into **0 at** and **1 at**.

   Check: **Value, 0 to 1** runs from near 0 to near 1.

5. In a second window, open the room with live numbers and click your group's number in the list.

   Check: your station wakes when you move and goes dark again, near 0, when you stop.

Things to know:

- The address has to start with `http://localhost:8000`. The bench page takes lines from a page on your own laptop and from nowhere else, and it remembers your key and your range for that address. Opened by double-click, the page says so and stops.
- Close any other bench tab for your group, Tuesday's included. Two tabs both send, and the room gets both.
- Keep the camera window in view. A window that is minimized or hidden behind another tab stops reading the camera, and the room shows your group asleep.
- The picture never leaves your laptop. Only the number does.
- The face model loads from the internet each time the page opens. If the page says the model did not load, check the wifi, then tell your teacher.
- Your number is the line marked `THIS IS THE LINE`. To send something else, change what that line measures. The call is `print('name', number)`: a name, then a number.

Two full examples run on this site: [how open a mouth is](https://flyinthelyceum.github.io/metavation-commons/camera/mouth.html) and [how far along a face scan is](https://flyinthelyceum.github.io/metavation-commons/camera/scan.html). The group number is set near the top of each file.

## 4. From your repo to the room

Your piece reaches the room from your repo's `main` branch and from nowhere else.

1. Merge your pull request into `main`.
2. Wait. Every ten minutes a script called the collector reads every group's `main`. It runs your `output.js` in a copy of the room with your number at 0, 0.5, 1 and 0 again.
3. Open [the status page](https://flyinthelyceum.github.io/metavation-commons/status.html). Your row says **its own piece** and names your commit, or it says why your file was kept out.
4. Reload the room.

If your file is kept out, your station keeps the last file of yours that ran. Until one runs, it shows a stand-in. Fix the file, merge again, and wait for the next pass.

A file is kept out when:

- the room switches it off: it threw an error, or `update` is too slow. The sandbox shows you the same error first.
- it has an `import` line.
- it freezes the page (a loop that never ends).
- it reaches for another website, or changes the page around the room.
- a student's name or GitHub login is in the code itself. Names in comments are fine in your repo; they are blanked in the room's copy, because the room is a public page.

The room freezes on the date the status page shows. What `main` holds at that minute is what the room shows afterwards.
