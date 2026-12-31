# Rust In Peace

A colour sensor that reads how far iron has rusted, and gives it a verdict: low, medium or high.

[![Rust In Peace: an Arduino, a colour sensor probe over four steel samples, and an LCD that says Rust: HIGH](public/img/og.jpg)](https://rust-in-peace.vercel.app)

**[Open the site](https://rust-in-peace.vercel.app)** to take the 3D model apart, drag a probe along rusting steel and see how it works.

## The problem

Rust gets judged by looking. The answer changes with the light and with the person, and it leaves no number to compare next month. We wanted something small, low-cost and repeatable that puts a number on it.

## The idea

Clean steel sends every colour back about equally. Rust soaks up blue and returns red. So the sketch shines a white lamp on the metal, compares what comes back with white paper, and divides red by blue.

| Rust Index (red ÷ blue) | Verdict | Light |
| --- | --- | --- |
| under 1.25 | Low | green |
| 1.25 to 1.70 | Medium | blue |
| 1.70 and up | High | red |

The two limits are starting points. Tune them at the top of the sketch with your own samples.

## Build it

![Circuit diagram](docs/circuit.png)

| From | To |
| --- | --- |
| LCD and TCS34725: GND, VCC/VIN, SDA, SCL | GND, 5V, A4, A5 |
| TCS34725 LED pin | D9 |
| RGB LED red, green, blue, each through 220 Ω | D10, D11, D12 |
| RGB LED longest leg | GND |

1. In the Arduino IDE, install **Adafruit TCS34725** and **LiquidCrystal I2C** (Frank de Brabander).
2. Open [`code/RustInPeace/RustInPeace.ino`](code/RustInPeace/RustInPeace.ino) and upload it to an Uno.
3. Press reset. Put the probe on white paper when the screen asks, then on the metal.

The probe is a 7 mm tall tube of black card with the sensor face down on top. It keeps the room light out and the distance the same.

## What's in here

| Folder | What it is |
| --- | --- |
| `code` | the Arduino sketch |
| `public` | the site: plain HTML, CSS and JavaScript, with three.js for the model |
| `api`, `lib` | the private photo page: PIN check, uploads, storage |

The readings on the 3D display and in the photo of the LCD are expected values for each sample, worked out from theory.

## Team

Swarit Khanang, Kartik Saindane and Omkar Dolas, guided by Prof. Nilima Main. First-semester Engineering Chemistry project, December 2026.

Fonts: Unbounded and Manrope, SIL Open Font License. 3D: three.js, MIT.
