# iPhone simulator

A run whose checkout holds an Xcode project, or an Expo app, gets a
**Simulator** tab in the side panel (⌘B), next to Chat. Pick an iPhone or iPad,
press **Start simulator**, and tap, swipe and type in it. **Ask to run the app** writes a
request in Chat that names the simulator, for you to send. The tab stays open as
you switch between runs on iOS apps, until you close it or pick another tab.

It is on by default. Switch it off in **Settings → Plugins**.

It needs a Mac with Apple silicon, Xcode and Node.js 20 or newer, and works only
in Orc on that Mac, not on a paired phone or a linked computer.

The screen comes from [serve-sim](https://github.com/EvanBacon/serve-sim), which
Orc installs in `~/.orc/tools/serve-sim` the first time. Its viewer runs only
while a Simulator tab shows it: it stops about three minutes after the last one
closes, and with Orc. The simulator itself stays on, since an agent may be using
it, until **Shut down**.

To move to a newer serve-sim, change `VERSION` in `backend.py`, then check
starting, tapping, typing and shutting down on a Mac.
