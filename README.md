# Shelf Life

A little VR shop game. Order stock, fill the shelves, set your prices and ring people up before they get impatient. Play alone or with up to 3 friends.

It runs in the browser, so it works on Quest 2 and Quest 3 straight from the Meta Quest Browser with nothing to install. You can also play on a PC with mouse and keyboard.

## Controls

**Quest:** grip = grab, trigger = use / stock shelves / press buttons, left stick = move, right stick = turn

**PC:** WASD = move, mouse = look, E or right click = grab / drop, left click = use

## Running it

It's all static files, so any web host works. VR needs https, which GitHub Pages gives you for free.

To try it on your own computer, run `python -m http.server` in this folder and open http://localhost:8000

## Multiplayer

"Host online" gives you a 5 letter room code that friends type in to join. Players connect to each other directly (WebRTC). The free PeerJS server is only used so players can find each other.

## Tweaking

`src/config.js` has the products, prices, shelf costs, day length and everything else balance related. Your progress saves in the browser.
