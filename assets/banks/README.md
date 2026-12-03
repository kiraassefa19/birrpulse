# Bank logos

Put a logo here and BirrPulse shows it for that bank by default, on Home, in Banks & wallets and on the widget, so
people do not have to choose a picture themselves. Without a file, the bank gets its coloured initials tile.

**File name:** the bank's id in capitals, `.png`:

| Bank | File |
| --- | --- |
| CBE | `CBE.png` |
| telebirr | `TELEBIRR.png` |
| Coop Bank of Oromia | `CBO.png` |
| Awash, Dashen, Abyssinia, Abay, Amhara, Anbesa, Berhan, Bunna, Enat, Global, Hibret, Nib, Shabelle, Siket, Siinqee, Tsedey, Wegagen, ZamZam, Zemen, M-Pesa | `AWASH.png`, `DASHEN.png`, `ABYSSINIA.png`, `ABAY.png`, `AMHARA.png`, `ANBESA.png`, `BERHAN.png`, `BUNNA.png`, `ENAT.png`, `GLOBAL.png`, `HIBRET.png`, `NIB.png`, `SHEBELE.png`, `SIKET.png`, `SINQEE.png`, `TSEDEY.png`, `WEGAGEN.png`, `ZAMZAM.png`, `ZEMEN.png`, `MPESA.png` |
| Oromia International Bank | `OROMIA_INTERNATIONAL.png` |

A bank you added yourself ("Zemen Bank") gets its logo from its name or sender, whatever id it was given.

**Format:** square PNG, 256 x 256 pixels, the logo filling the square (the app crops it to a circle or rounded square),
under about 60 KB.

**Easiest way (many at once):** drop the pictures here with any name that contains the bank's name (`zemen-bank.png`, `cbe.jpg`, `Awash-bank-logo.png`; PNG, JPEG, WebP or SVG all work) and run `npm run logos:import`. It trims the margins, fits each logo in a 256 px white square with even padding, saves it as `<KEY>.png` and moves your original into `source/`. SVG files need `pip install cairosvg`.

**One at a time:** `npm run logo -- CBE ~/Downloads/cbe-logo.png` crops any picture to a square, scales it to 256 px, saves it here under the right name and registers it. Then rebuild the app.

**After adding or removing a file by hand** run `npm run logos` (the build scripts do it for you).

**Rights:** these are other companies' trademarks. Only add a logo you have permission to use, for example from the
bank's published brand guidelines or in writing. Showing a logo next to a bank's name to say whose messages are read is
one thing; looking like the bank's own app is another, and Google Play removes apps for that. The About page already
says BirrPulse is not affiliated with any bank. Keep that, and never use a bank's logo as the app's own icon.
