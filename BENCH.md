# Bench and sandbox: from your file to the room

Two pages, both in this repo. Replace `NN` with your group number (3, or 03 both work).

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
- In Safari, Firefox and on a phone the page cannot watch your file. After each save, pick or drop the file again.
- A save that has not been noticed: press **Try again**.

**When your file has a mistake** a red panel shows the message, the line in your file and the lines around it. Fix the file and save it. It reloads itself. A typing mistake the browser cannot run at all (a missing bracket) gives no line: press F12 (on a Mac: Option+Command+J) to open the Console, and it names the line. A change to `group.json` needs a page reload.

This is only your picture of the piece. To put it in the room, your file goes into the repo the way your teacher shows you.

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
