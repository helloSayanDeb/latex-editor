const letters = [
  "█   █  █████  █████   ███   █   █  ███  █      █    ",
  "█   █  █         █   █   █  █   █   █   █      █    ",
  "█   █  ████     █    █   █  █   █   █   █      █    ",
  " █ █   █       █     █ █ █  █   █   █   █      █    ",
  "  █    █████  █████   ███    ███   ███  █████  █████",
  "                         █"
];

function banner(columns, rows) {
  return columns >= 56 && rows >= 20 ? letters : ["✻ Vezquill"];
}
module.exports = { banner };
