# Changelog

## 0.3.0 - 2026-12-20

- Every app answers `GET /up` and `HEAD /up` with `200 ok` and `cache-control: no-store`, for load balancers and container health checks. An app that declares its own `/up` route answers instead.

## 0.2.0 - 2026-12-13

- The CLI help is grouped, aligned and coloured with Hotspur's palette: commands in sections, descriptions in one column, and notes wrapped to the terminal's width. Every command answers `--help`, `-h` and `hotspur help COMMAND` the same way, and a group such as `hotspur db` shows its commands. Colour follows `NO_COLOR`, `FORCE_COLOR` and whether output is a terminal.
- An unknown command says so in one line instead of printing the whole help.
- `hotspur install NAME` adds a spur and mounts it: it wraps the app in `NAME.mount(...)` in `application.pooka` and imports it, or runs the command the spur names, such as `hotspur admin install`. A spur already listed is only mounted, one already mounted is left alone, and a spur without an automatic mount shows how to use it. Names that are not spurs still go to `pooka add`. `hotspur add spur` still only adds.
- A spur's `spur.toml` says how it is installed, with `install = "mount"` or `install = "hotspur COMMAND"`. `hotspur new spur` writes `install = "mount"` and a one-argument `mount(application)`.
- `hotspur/tools`: development tools register a card, and a dashboard lists what is registered, so it shows only the tools an app installed.
- `Application.with_routes` and `with_middleware` return the same app with other routes or middleware, and keep an API app an API app.
- `hotspur admin install` mounts the panel in any `app.Ready(...)`, not only a new app's.
- New apps and spurs depend on Hotspur up to the next major version: `>= 0.2.0 and < 1.0.0` rather than `< 0.3.0`.
- `install.sh` is executable, so `./install.sh` works from a checkout.

## 0.1.0

- Initial release of `hotspur`, a web framework for Pooka on Whiplash, and of the `hotspur` command-line tool.
- Licensed under the Apache License, Version 2.0.
