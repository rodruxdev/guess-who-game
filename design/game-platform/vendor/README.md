# Vendored library

| Field | Value |
| --- | --- |
| Name | three.js |
| Version | 0.159.0 (r159) |
| File | `three.0.159.0.min.js`, copied from `build/three.min.js` in the npm package |
| Source URL | https://registry.npmjs.org/three/-/three-0.159.0.tgz |
| sha256 | `7b1c5d75b28d9de15042e2b374f83566d8c7146697af8fdeb4558b0fb528a585` |
| Size | 668024 bytes |
| License | MIT, see `three.LICENSE.txt` |

The four artboards load this file with a relative path. If it is missing, they switch to a playable CSS 3D board.

The file logs one deprecation warning when it loads. That is expected: the notice says this classic script build is removed in r160, and the artboards need a classic script because they open as single files. The production app should install `three` as a normal module instead.

Check the file with:

```sh
sha256sum three.0.159.0.min.js
```
