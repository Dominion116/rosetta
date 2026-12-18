# Ground truth: the SPC example

> **Never put any of this into a model prompt, a digest, an analyser setting or anything the loop can see.** It exists only to check results, write engine tests and prepare the demo. If the loop gets these facts, the demo proves nothing.

## The files

Source: test data of [rohanisaac/spc](https://github.com/rohanisaac/spc), a Python reader licensed GPL-3.0. The files were added on 10 May 2016, and the repository does not say who recorded them. Downloaded on 16 December 2026 from
`https://raw.githubusercontent.com/rohanisaac/spc/master/test_data/<NAME>.SPC`.

**Training and demo set (7 files).** All seven appear to come from one spectrometer in 2014 and share one layout.

| File | Bytes | Memo in the file | Points | X range (cm⁻¹) | SHA-256 |
|---|---|---|---|---|---|
| HENE25.SPC | 2,040 | HeNe laser | 51 | 15820 → 15815 | c2efc1ec…5c4d817 |
| HENE27.SPC | 2,040 | HeNe laser | 51 | 15820 → 15815 | 2f2f1a33…fb9568e |
| KRY3.SPC | 2,443 | Krypton Lamps | 151 | 15590 → 15575 | bed9c612…3affb |
| KRY4.SPC | 2,843 | Krypton Lamps | 251 | 15500 → 15475 | 1bd0b232…20139 |
| KRY5.SPC | 3,843 | Krypton Lamps | 501 | 17050 → 17000 | 233b8bed…cb5f |
| RUBY18.SPC | 3,846 | Big Ruby crystal | 501 | 14700 → 14200 | 0d5420e0…2adc2b238 |
| MERC.SPC | 13,871 | Mercury lamp, exit: 20um, entrance: 200um | 3001 | 20000 → 17000 | 8790e687…ff2c35 |

**Do not use** RAMAN.SPC (1994, a different instrument) or TS01.SPC (2004). They make a good test of whether a finished description handles a sibling file.

Full hashes, so you can confirm a download is identical:

```
c2efc1ece065ebf0f525b6289a115bbf970a65bb102fddca0ec35ceff5c4d817  HENE25.SPC
2f2f1a330bf397592d407bff2e380e597884e943ef459066f93dc7018fb9568e  HENE27.SPC
bed9c612e2873ec64256b295c5af96c86833a3331e64a550c7a7c7c9d403affb  KRY3.SPC
1bd0b2321c0c3209daf9b01374b8565769574e2ed18871ae46e0fb1880220139  KRY4.SPC
233b8bed159a318c723ce94e62d5e2827d361cef442d507beaaece131c35cb5f  KRY5.SPC
0d5420e0e121c2dd665d61c5b7c7c87425913bc2a2bc013daeb7f5eeadc2b238  RUBY18.SPC
8790e687a43c39e8b181ae09d055c8d1b1c8ae1821b2fc16ffca7c6362ff2c35  MERC.SPC
```

## Layout

This layout was confirmed on 16 December with a throwaway reader on all 7 files. In every file the data ended exactly at the log offset. All values are little-endian.

| Offset | Size | Field | Notes |
|---|---|---|---|
| 0 | 1 | flags | `0x20` in all 7 |
| 1 | 1 | version | `0x4B`, the "new" SPC format |
| 2 | 1 | experiment type | |
| 3 | 1 | exponent | signed. Y values = raw int32 × 2^(exponent − 32) |
| 4 | 4 | number of points | u32 |
| 8 | 8 | first X | f64 |
| 16 | 8 | last X | f64. X is evenly spaced between the two |
| 24 | 4 | number of subfiles | u32, 1 in all 7 |
| 28 | 1 | X units code | 0 |
| 29 | 1 | Y units code | 0 |
| 32 | 4 | date | packed u32: year = bits 20 and up, month = bits 16–19, day = bits 11–15, then hour and minute |
| 88 | 130 | memo | zero-terminated ASCII, as in the table above |
| 248 | 4 | log block offset | u32 = 512 + 32 + 4 × points |
| 512 | 32 | subfile header | |
| 544 | 4 × points | Y values | int32 |
| log offset | rest | log block | header plus text, to the end of the file |

Large parts of 36 to 511 are zero. The `pad` node in the RDL exists for these runs.

Check that the offsets agree with the file sizes. For HENE25, 512 + 32 + 4 × 51 = 748, which is the log offset, and the log block runs from byte 748 to byte 2,040.

## Physics check for the demo

Strongest peaks found with the throwaway reader. They are the highest sample points, so they are accurate only to the sample spacing.

| Source | Decoded peak (cm⁻¹) | Reference, vacuum (cm⁻¹) | Difference |
|---|---|---|---|
| He-Ne laser, 632.8 nm | 15816.8 and 15816.9 | 15798.0 | +18.8 |
| Mercury green, 546.07 nm | 18332 | 18307.4 | +24.6 |
| Mercury yellow, 576.96 nm | 17350 | 17327.6 | +22.4 |
| Mercury yellow, 579.07 nm | 17287 | 17264.5 | +22.5 |

- The mercury yellow pair is 63 cm⁻¹ apart in the data and 63.1 cm⁻¹ apart in reference tables. Because both lines are shifted by the same amount, the spacing is the cleaner check.
- Every line is shifted by about +19 to +25 cm⁻¹, which suggests a fixed calibration offset in the instrument.
- References are standard air wavelengths converted to vacuum wavenumbers. Recheck them against a reference table before using them in the video.
- If Rosetta decodes the Y scale or the X axis wrongly, these peaks land in the wrong place. That is the independent check the demo relies on.

## Things the engine must handle for this example

- A shared exponent stored in the header scales every Y value (the `scaleExp` addition in CLAUDE.md).
- Long zero runs in the header (the `pad` node).
- Derived fields: the log offset follows from the point count. File size or the log length might be another relation, but this was not checked.
- The log block is mostly text and should not be left entirely as unexplained bytes. Check how much of it the strings analyser explains.
- Things left unchecked on 16 December: the subfile header contents, the log block's internal layout, the hour and minute bits of the date, and the meaning of bytes 2 and 28 to 31.
