/* Page logic for the calculator. MIT license. */
(function () {
  "use strict";
  var A = window.AudioCalc;
  var $ = function (id) { return document.getElementById(id); };
  var STATUS = {
    ok: "Within target",
    peak: "Level fits, peak too high",
    loud: "Too loud, turn down",
    quiet: "Too quiet, turn up"
  };

  function cell(text, cls) {
    var td = document.createElement("td");
    td.textContent = text;
    if (cls) td.className = cls;
    return td;
  }

  function signed(x) { return (x > 0 ? "+" : "") + x.toFixed(1); }

  function showError(el, msg) {
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  function sizeInputs() {
    return {
      seconds: A.parseDuration($("duration").value),
      sampleRate: Number($("sampleRate").value),
      bitDepth: Number($("bitDepth").value),
      channels: Number($("channels").value)
    };
  }

  function renderSize() {
    var body = $("sizeRows");
    body.textContent = "";
    var o;
    try {
      o = sizeInputs();
      showError($("sizeError"), "");
      $("duration").removeAttribute("aria-invalid");
    } catch (e) {
      showError($("sizeError"), e.message);
      $("duration").setAttribute("aria-invalid", "true");
      $("sizeSummary").textContent = "";
      $("fitResult").textContent = "";
      return;
    }
    A.sizeTable(o).forEach(function (r) {
      var tr = document.createElement("tr");
      tr.appendChild(cell(r.label));
      tr.appendChild(cell(r.estimate ? A.formatBytes(r.low) + " to " + A.formatBytes(r.bytes) : A.formatBytes(r.bytes), "num"));
      tr.appendChild(cell(r.estimate ? A.formatMiB(r.low) + " to " + A.formatMiB(r.bytes) : A.formatMiB(r.bytes), "num"));
      tr.appendChild(cell(r.kbps ? Math.round(r.kbps).toLocaleString("en-US") + " kbps" : "varies", "num"));
      body.appendChild(tr);
    });
    var rate = A.pcmBitrate(o.sampleRate, o.bitDepth, o.channels);
    $("sizeSummary").textContent = A.formatDuration(o.seconds) + " at " + (o.sampleRate / 1000) + " kHz, " + o.bitDepth +
      "-bit, " + o.channels + (o.channels === 1 ? " channel" : " channels") + ": uncompressed PCM runs at " +
      (rate / 1000).toLocaleString("en-US") + " kbps, about " + A.formatBytes(Math.round(rate / 8 * 60)) + " per minute.";
    renderFit(o);
  }

  function fillFitFormats() {
    var sel = $("fitFormat");
    var opts = [["pcm", "WAV or AIFF (settings above)"]].concat(A.LOSSY_KBPS.map(function (k) { return ["cbr" + k, "MP3 or AAC " + k + " kbps"]; }));
    opts.forEach(function (o) {
      var op = document.createElement("option");
      op.value = o[0];
      op.textContent = o[1];
      if (o[0] === "pcm") op.selected = true;
      sel.appendChild(op);
    });
  }

  function renderFit(o) {
    var mb = Number($("limit").value);
    var fmt = $("fitFormat").value;
    if (!(mb > 0)) { $("fitResult").textContent = "Enter a size limit above zero."; return; }
    var bps = fmt === "pcm" ? A.pcmBitrate(o.sampleRate, o.bitDepth, o.channels) : Number(fmt.slice(3)) * 1000;
    var sec = A.secondsForBytes(mb * 1e6, bps);
    $("fitResult").textContent = mb + " MB holds about " + A.formatDuration(sec) + " of audio in this format.";
  }

  function renderLufs() {
    var body = $("lufsRows");
    body.textContent = "";
    var rows;
    try {
      rows = A.headroomAll($("lufs").value, $("tp").value);
      showError($("lufsError"), "");
    } catch (e) {
      showError($("lufsError"), e.message);
      return;
    }
    rows.forEach(function (r) {
      var tr = document.createElement("tr");
      tr.className = "st-" + r.status;
      tr.appendChild(cell(r.name));
      tr.appendChild(cell(r.target + " LUFS", "num"));
      tr.appendChild(cell(r.tpMax + " dBTP", "num"));
      tr.appendChild(cell(signed(r.gain) + " dB", "num"));
      tr.appendChild(cell(r.peakAfter.toFixed(1) + " dBTP", "num"));
      var text = STATUS[r.status];
      if (r.limiterDb > 0) text += "; limit peaks by " + r.limiterDb.toFixed(1) + " dB";
      tr.appendChild(cell(text, "status"));
      body.appendChild(tr);
    });
  }

  function renderNotes() {
    var ul = $("targetNotes");
    A.TARGETS.forEach(function (t) {
      var li = document.createElement("li");
      var b = document.createElement("strong");
      b.textContent = t.name + ": " + t.lufs + " LUFS, " + t.tp + " dBTP" + (t.kind === "practice" ? " (common practice)" : "") + ". ";
      li.appendChild(b);
      li.appendChild(document.createTextNode(t.note));
      ul.appendChild(li);
    });
  }

  ["duration", "sampleRate", "bitDepth", "channels", "limit", "fitFormat"].forEach(function (id) {
    $(id).addEventListener("input", renderSize);
    $(id).addEventListener("change", renderSize);
  });
  ["lufs", "tp"].forEach(function (id) { $(id).addEventListener("input", renderLufs); });
  ["sizeForm", "fitForm", "lufsForm"].forEach(function (id) {
    $(id).addEventListener("submit", function (e) { e.preventDefault(); });
  });

  fillFitFormats();
  renderNotes();
  renderSize();
  renderLufs();
})();
