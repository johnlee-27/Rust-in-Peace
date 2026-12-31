/*
  RUST IN PEACE
  Reads how far iron has rusted, and gives it a verdict.

  Arduino Uno + TCS34725 colour sensor + 16x2 I2C LCD + RGB LED
  Libraries: "Adafruit TCS34725" (Adafruit), "LiquidCrystal I2C" (Frank de Brabander)

  LCD        GND-GND  VCC-5V  SDA-A4  SCL-A5
  TCS34725   GND-GND  VIN-5V  SDA-A4  SCL-A5  LED-D9
  RGB LED    red-220R-D10  green-220R-D11  blue-220R-D12  longest leg-GND

  One press of RESET runs one test:
  white paper (8 s to place) > calibrate > metal (8 s to place) > verdict.
*/

#include <Wire.h>
#include <Adafruit_TCS34725.h>
#include <LiquidCrystal_I2C.h>

// ---------------------------------------------------------------- settings
const float LOW_LIMIT  = 1.25;     // Rust Index below this: LOW
const float HIGH_LIMIT = 1.70;     // Rust Index from here up: HIGH
const int   PLACE_TIME = 8;        // seconds to place the probe
const int   N_READINGS = 10;       // readings averaged per step

const int LAMP  = 9;               // the sensor board's own white LED
const int RED   = 10;              // HIGH rust
const int GREEN = 11;              // LOW rust
const int BLUE  = 12;              // MEDIUM rust

#define LAMP_ON HIGH               // swap to LOW if your board's lamp stays off

// Sensitivity is picked on the white paper, from these steps
const tcs34725Gain_t GAINS[] = {TCS34725_GAIN_1X, TCS34725_GAIN_4X,
                                TCS34725_GAIN_16X, TCS34725_GAIN_60X};
const uint8_t TIMES[] = {TCS34725_INTEGRATIONTIME_154MS,
                         TCS34725_INTEGRATIONTIME_50MS,
                         TCS34725_INTEGRATIONTIME_24MS};
int gainIdx = 1, timeIdx = 0;      // start at 4x, 154 ms

Adafruit_TCS34725 tcs(TCS34725_INTEGRATIONTIME_154MS, TCS34725_GAIN_4X);
LiquidCrystal_I2C *lcd = nullptr;
uint8_t lcdAddr = 0;
bool sensorSeen = false;

struct Reading { float r, g, b, c; bool steady; };
Reading white;


// ---------------------------------------------------------------- display
void lcdStart() {
  lcd->init();
  lcd->backlight();
  Wire.setClock(50000);            // slow I2C survives long jumper wires
}

void show(const char *line1, const char *line2) {
  if (lcd) {
    if (Wire.getWireTimeoutFlag()) {   // a message was cut short: restart the LCD
      Wire.clearWireTimeoutFlag();
      lcdStart();
    }
    char buf[17];
    snprintf(buf, sizeof(buf), "%-16s", line1);
    lcd->setCursor(0, 0); lcd->print(buf);
    snprintf(buf, sizeof(buf), "%-16s", line2);
    lcd->setCursor(0, 1); lcd->print(buf);
  }
  Serial.print(line1); Serial.print("  |  "); Serial.println(line2);
}

void indicate(int pin) {           // one colour on, or 0 for none
  digitalWrite(RED,   pin == RED);
  digitalWrite(GREEN, pin == GREEN);
  digitalWrite(BLUE,  pin == BLUE);
}


// ---------------------------------------------------------------- I2C
void scanBus() {
  sensorSeen = false;
  for (uint8_t a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() != 0) continue;
    if (a == 0x29) sensorSeen = true;
    if (!lcdAddr && ((a >= 0x20 && a <= 0x27) || (a >= 0x38 && a <= 0x3F)))
      lcdAddr = a;
  }
}


// ---------------------------------------------------------------- sensor
float fullScale() {
  long fs = (256L - TIMES[timeIdx]) * 1024L;
  return fs > 65535 ? 65535 : fs;
}

void applySettings() {
  tcs.setGain(GAINS[gainIdx]);
  tcs.setIntegrationTime(TIMES[timeIdx]);
  delay(10);
  uint16_t r, g, b, c;
  tcs.getRawData(&r, &g, &b, &c);  // the first reading after a change is mixed: drop it
}

Reading readAvg(int n) {
  Reading a = {0, 0, 0, 0, true};
  float cMin = 1e9, cMax = 0;
  for (int i = 0; i < n; i++) {
    uint16_t r, g, b, c;
    tcs.getRawData(&r, &g, &b, &c);
    a.r += r; a.g += g; a.b += b; a.c += c;
    cMin = min(cMin, (float)c);
    cMax = max(cMax, (float)c);
  }
  a.r /= n; a.g /= n; a.b /= n; a.c /= n;
  if (a.c > 0 && (cMax - cMin) / a.c > 0.08) a.steady = false;   // probe moved
  return a;
}

// White paper should fill 12-65 % of the scale. Shiny metal can be brighter.
bool autoRange() {
  for (int step = 0; step < 10; step++) {
    float fill = readAvg(3).c / fullScale();
    if (fill > 0.65) {
      if (gainIdx > 0) gainIdx--;
      else if (timeIdx < 2) timeIdx++;
      else return fill < 0.95;
    } else if (fill < 0.12) {
      if (timeIdx > 0) timeIdx--;
      else if (gainIdx < 3) gainIdx++;
      else return true;
    } else {
      return true;
    }
    applySettings();
  }
  return true;
}

Reading steadyReading() {
  Reading x;
  for (int tries = 0; tries < 3; tries++) {
    x = readAvg(N_READINGS);
    if (x.steady) return x;
    show("Moved! Hold it", "still...");
    delay(1500);
    show("Measuring again", "Hold still");
  }
  return x;
}


// ---------------------------------------------------------------- the test
void countdown(const char *title) {
  char line2[17];
  for (int s = PLACE_TIME; s > 0; s--) {
    snprintf(line2, sizeof(line2), "Starting in %d s", s);
    show(title, line2);
    delay(1000);
  }
}

void calibrateWhite() {
  while (true) {
    countdown("Put on WHITE");
    show("Calibrating...", "Hold still");
    bool rangeOk = autoRange();
    white = steadyReading();

    if (!rangeOk || white.c >= fullScale() * 0.95) {
      show("Too bright!", "Raise the probe");
    } else if (white.r < 30 || white.g < 30 || white.b < 30) {
      show("Too dark! Is the", "LED on? Paper?");
    } else {
      break;
    }
    delay(3000);
  }
  show("White saved!", "");
  delay(1500);
}

void judgeMetal() {
  countdown("Put on METAL");
  show("Measuring...", "Hold still");
  Reading metal = steadyReading();

  // how much of each colour came back, compared with white paper
  float r = metal.r / white.r;
  float g = metal.g / white.g;
  float b = metal.b / white.b;
  if (b < 0.001) b = 0.001;

  float rustIndex  = r / b;        // rust keeps blue, returns red
  float brightness = (r + g + b) / 3;

  const char *level;
  int colour;
  if (rustIndex < LOW_LIMIT)       { level = "LOW";    colour = GREEN; }
  else if (rustIndex < HIGH_LIMIT) { level = "MEDIUM"; colour = BLUE;  }
  else                             { level = "HIGH";   colour = RED;   }

  char line1[17], line2[17], ri[8], br[8];
  snprintf(line1, sizeof(line1), "Rust: %s", level);
  dtostrf(rustIndex, 4, 2, ri);
  dtostrf(brightness, 4, 2, br);
  snprintf(line2, sizeof(line2), "RI=%s Br=%s", ri, br);
  show(line1, line2);
  indicate(colour);
}


void setup() {
  pinMode(LAMP, OUTPUT);
  pinMode(RED, OUTPUT);
  pinMode(GREEN, OUTPUT);
  pinMode(BLUE, OUTPUT);
  digitalWrite(LAMP, LAMP_ON);     // stays on for the whole test
  indicate(0);

  Serial.begin(9600);
  Wire.begin();
  Wire.setWireTimeout(25000, true);   // a loose wire must never freeze the program
  Wire.setClock(50000);
  delay(400);
  scanBus();

  if (lcdAddr) {
    lcd = new LiquidCrystal_I2C(lcdAddr, 16, 2);
    lcdStart();
  }
  show("Rust In Peace", "Starting...");
  delay(1500);

  while (!sensorSeen || !tcs.begin(0x29, &Wire)) {
    show("Sensor not found", "Check A4/A5");
    delay(2000);
    scanBus();
  }
  Wire.setClock(50000);
  applySettings();

  calibrateWhite();
  judgeMetal();                    // the verdict stays until RESET
}

void loop() {}
