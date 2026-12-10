# Mexican Train scores

A scoring app for Mexican Train dominoes. The big screen shows the track, a station for each player and the standings. Players scan a QR code and enter their scores on their phones. Nobody has to log in.

- `index.html`: the big screen
- `play.html`: the phone screen (players get here from the QR code)
- `js/config.js`: where your Firebase settings go
- `firestore.rules`: the database security rules

## Try it before setting anything up

With `js/config.js` left empty, the app runs in demo mode. Demo mode only works in tabs on one computer, but it's a quick way to see everything working.

1. Open the big screen page and press **New game**.
2. Click **Open a test player** under the QR code. Do this once for each pretend player.
3. Play a round, switching between the tabs.

## Set up Firebase (once)

1. Go to console.firebase.google.com and sign in with your Google account.
2. **Create a project.** Any name works, such as "mexican-train". You can turn Google Analytics off.
3. **Add a web app.** On the project's home page, click the web icon (`</>`), give it a nickname and register it. Firebase shows a block of settings called `firebaseConfig`. Copy the values into `js/config.js`.
4. **Turn on anonymous sign-in.** Open Authentication in the left-hand menu, click **Get started**, then **Sign-in method**, then **Anonymous**, switch it on and save.
5. **Add your website's address.** Still in Authentication, open **Settings**, then **Authorized domains**, and add `YOUR-GITHUB-USERNAME.github.io`.
6. **Create the database.** Open Firestore in the left-hand menu and click **Create database**. Choose a London location (`europe-west2`) and production mode.
7. **Add the security rules.** In Firestore, open the **Rules** tab, replace everything with the contents of `firestore.rules`, and click **Publish**.

Keep the project on the free Spark plan. It needs no payment card, so it can't charge you.

The `apiKey` in `js/config.js` will be visible on GitHub. That's normal for Firebase web apps: the key only identifies your project, and the security rules are what protect it.

## Put it on GitHub Pages

1. Create a new **public** repository on GitHub, for example `mexican-train`.
2. Upload all the files and folders, keeping the same structure (`css`, `js`, `js/vendor`).
3. In the repository, go to **Settings**, then **Pages**. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a minute or two, the big screen is at `https://YOUR-GITHUB-USERNAME.github.io/mexican-train/`.

## Game night

1. Open the big screen page on the TV or laptop and press **New game**. Choose whether the double blank is worth 0 or 50 first.
2. Everyone scans the QR code one at a time, going clockwise round the table. They type a name and pick the colour of their train.
3. If the order on screen doesn't match the table, fix it with the arrows. Then press **Start game**.
4. Each round, whoever has the engine double taps **I've got it!**. If nobody has it, press **Nobody has it** for the boneyard reminder, or click a station to choose who starts.
5. When the round ends, press **Round over: count up**. Players tap in the dominoes left in their hand, type a total, or tap **I went out**, then **Lock it in**.
6. Once everyone's in, press **Reveal the round**. Make sure the sound is on.

The space bar presses the main button, which is handy with a wireless keyboard. **Scoresheet** shows every score and lets you correct one.

## Artwork

Your drawings live in `assets/source`: `centre.png` (the centre piece) and `train.png` (the train, drawn in white from above, front pointing down). The app uses smaller copies built from them:

- `assets/hub.webp`: the centre piece
- `assets/trains/train-<colour>.webp`: one train per colour, with only the white paintwork recoloured
- `assets/trains/train-results.webp`: the maroon train that delivers the results

After replacing a drawing or changing the colours in `js/rules.js`, rebuild the copies with `python3 tools/make_assets.py` (needs Python with Pillow and numpy).

## Coming next

Your station artwork, open-train markers, the last-tile horn, commentary, round awards and the baggage-car chart.
