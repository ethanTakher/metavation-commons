// HLK-LD2450 radar -> Nano 33 IoT -> bench page.
// The radar talks on Serial1 (D0 = RX, D1 = TX) at 256000 baud.
// The bench page reads "name number" lines on USB Serial at 115200.
// Prints, about 10 times a second:
//   cm  distance to the nearest target, in centimeters
//   x   that target's left/right offset, in centimeters (negative = left)
//   n   how many targets the radar sees (0 to 3)
// With no target, cm and x hold their last value and n reads 0.

const uint8_t HEAD[4] = {0xAA, 0xFF, 0x03, 0x00};
const uint8_t TAIL[2] = {0x55, 0xCC};
const int FRAME = 30;           // 4 header + 3 targets x 8 bytes + 2 tail

uint8_t buf[FRAME];
int filled = 0;
float lastCm = 0, lastX = 0;
unsigned long lastPrint = 0, lastFrame = 0;

int16_t decode(uint8_t lo, uint8_t hi) {
  uint16_t raw = lo | (hi << 8);
  // LD2450 sign rule: top bit 1 = positive, 0 = negative.
  int16_t mag = raw & 0x7FFF;
  return (raw & 0x8000) ? mag : -mag;
}

void handleFrame() {
  int n = 0;
  float bestCm = 1e9, bestX = 0;
  for (int t = 0; t < 3; t++) {
    const uint8_t *p = buf + 4 + t * 8;
    bool empty = true;
    for (int i = 0; i < 8; i++) if (p[i]) { empty = false; break; }
    if (empty) continue;
    float xmm = decode(p[0], p[1]);
    float ymm = decode(p[2], p[3]);
    float cm = sqrt(xmm * xmm + ymm * ymm) / 10.0;
    n++;
    if (cm < bestCm) { bestCm = cm; bestX = xmm / 10.0; }
  }
  if (n > 0) { lastCm = bestCm; lastX = bestX; }
  lastFrame = millis();
  digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
  if (millis() - lastPrint >= 100) {
    lastPrint = millis();
    Serial.print("cm "); Serial.println(lastCm, 1);
    Serial.print("x ");  Serial.println(lastX, 1);
    Serial.print("n ");  Serial.println(n);
  }
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(115200);
  Serial1.begin(256000);
}

void loop() {
  while (Serial1.available()) {
    uint8_t b = Serial1.read();
    if (filled < 4) {                         // hunt for the header
      if (b == HEAD[filled]) buf[filled++] = b;
      else filled = (b == HEAD[0]) ? (buf[0] = b, 1) : 0;
      continue;
    }
    buf[filled++] = b;
    if (filled == FRAME) {
      if (buf[28] == TAIL[0] && buf[29] == TAIL[1]) handleFrame();
      filled = 0;
    }
  }
  // No radar frames for 2 s: say so on the same "name number" format.
  if (millis() - lastFrame > 2000 && millis() - lastPrint > 1000) {
    lastPrint = millis();
    Serial.println("n -1");
  }
}
