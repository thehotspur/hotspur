# Changelog

## Unreleased

- The CLI help is grouped, aligned and coloured with Hotspur's palette: commands in sections, descriptions in one column, and notes wrapped to the terminal's width. Every command answers `--help`, `-h` and `hotspur help COMMAND` the same way, and a group such as `hotspur db` shows its commands. Colour follows `NO_COLOR`, `FORCE_COLOR` and whether output is a terminal.
- An unknown command says so in one line instead of printing the whole help.
- `install.sh` is executable, so `./install.sh` works from a checkout.

## 0.1.0

- Initial release of `hotspur`, a web framework for Pooka on Whiplash, and of the `hotspur` command-line tool.
- Licensed under the Apache License, Version 2.0.
