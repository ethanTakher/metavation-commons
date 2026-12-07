# The five-minute board test

Web Serial is the part of Chrome that lets a web page read a board on a USB cable. As of 2026-12-07 the bench page's Web Serial code has never run against a real board: only its line reader has been tested, with lines played in by a script. Chrome asks a person to pick the port, so this test needs a person with a board in hand. It takes five minutes.

**You need:** a laptop with Chrome, a board whose sketch prints `name number` lines at 115200 (for example `cm 23.6`), a USB cable that carries data, and one group's key.

1. Plug the board in. Close the Arduino Serial Monitor if it is open.
2. In Chrome open `https://flyinthelyceum.github.io/metavation-commons/bench.html?g=3` (use the number of the group whose key you have). Type the key in the box at the bottom.
   **Pass:** the top of the page reads **Relay connected**.
3. Press **Connect**. Chrome shows a box listing ports. Pick the board (on a Mac its name starts with `usbmodem` or `usbserial`).
   **Pass:** **Board sending readings** within two seconds, and the **Reading** box shows the number from the board.
4. Move the sensor.
   **Pass:** the Reading follows it.
5. Hold the sensor at rest and press **This is 0**. Do the full move and press **This is 1**.
   **Pass:** **Value, 0 to 1** runs from near 0 to near 1.
6. In a second window open `https://flyinthelyceum.github.io/metavation-commons/?source=relay&url=wss://relay.aaand.space/room/ic` and click that group's number in the list.
   **Pass:** the station wakes when the sensor moves.
7. Pull the cable out.
   **Pass:** within three seconds the bench page reads "The board stopped. Trying to open it again." and within five more the station in the room reads **asleep**.
8. Plug the cable back in.
   **Pass:** readings come back with no click. If they do not, press **Connect** and pick the port again, and write down that it needed the click.

## If a step fails

| What you see | What it means |
|---|---|
| Step 3: the box lists no port for the board | The cable carries power only, or the board is not showing up on USB. Try another cable. This happened on 12-02. |
| Step 3: "Could not open the board" | Another program has the port. Close the Arduino Serial Monitor and any other bench tab. |
| Step 3: Board reads **connected, no reading** and Reading stays a dash | The page hears nothing it can read. Check that the sketch prints a name, a space and a number on each line, at 115200, and that the **Reading name** list shows the name the board prints. |
| Step 4: numbers arrive but jump or drop out | The sensor is at fault. On 12-02 a 5 volt distance sensor on a 3.3 volt board lost three readings in four. |
| Step 6: the bench page sends but the station stays asleep | Open the status line on the bench page: "refused your key" means the key is for another group. Otherwise reload the room window. |

If step 3 cannot be made to pass on any laptop, the fallback for class is the slider on the bench page, which sends a number down the same path with no board, while the board's numbers are read in the Arduino Serial Monitor.
