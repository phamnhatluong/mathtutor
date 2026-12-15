/*
 * v-leaderboards.js — Bảng Xếp Hạng Trực Tiếp Từ Firebase Firestore (#/leaderboards, #/arena)
 * & Lộ Trình Đặc Quyền Cộng Thêm 20% (#/roadmap).
 *
 * Đọc trực tiếp dữ liệu thật từ Firebase (`ecoPublic`, `studyPublic`, `examScores`, `publicUsers`)
 * kèm lắng nghe thời gian thực `onSnapshot` — tuyệt đối không chèn dữ liệu mẫu giả lập.
 */
(function () {
  'use strict';
  var h = App.h;

  function tierPill(tier, name, hasAura) {
    return h('span', {
      class: 'lb-tier-pill t' + tier + (hasAura ? ' is-legend' : '')
    }, App.icon(tier === 5 ? 'star' : tier >= 4 ? 'crown' : tier >= 3 ? 'hammer' : tier >= 2 ? 'compass' : tier >= 1 ? 'leaf' : 'cube'),
    'Bậc ' + tier + ' · ' + name);
  }

  function rankCell(rank) {
    if (rank <= 3) {
      return h('span', { class: 'lb-medal m' + rank, 'aria-label': 'Hạng ' + rank },
        App.icon(rank === 1 ? 'crown' : 'trophy'),
        String(rank)
      );
    }
    return h('span', { class: 'lb-rank-num' }, '#' + rank);
  }

  function avatarNode(row) {
    if (row.avatarUrl && /^https:\/\//.test(row.avatarUrl)) {
      return h('img', {
        class: 'avatar sm' + (row.hasLegendAura ? ' lb-ava-legend' : ''),
        src: row.avatarUrl,
        alt: row.name || 'Ảnh đại diện',
        loading: 'lazy'
      });
    }
    return h('span', {
      class: 'avatar sm' + (row.hasLegendAura ? ' lb-ava-legend' : '')
    }, String(row.name || '?').trim().charAt(0).toUpperCase());
  }

  function buildProgressionHeader(snap, onSimChange) {
    var g = snap.grant;
    var tiers = window.MTStudyCore.TIERS;

    var stepEl = window.LucianUI && LucianUI.milestoneStepper
      ? LucianUI.milestoneStepper(
          tiers.map(function (t) { return { label: t.minPct + '%', title: 'Bậc ' + t.tier + ': ' + t.name }; }),
          g.tier,
          function (idx) {
            var samplePcts = [10, 30, 50, 70, 90, 100];
            if (onSimChange) onSimChange(samplePcts[idx]);
          }
        )
      : null;

    var topWeak = snap.pendingWeaknesses && snap.pendingWeaknesses[0];
    var simCurrent = window.MTPlatform.gate.getSimulationOverride();
    var simValues = [
      ['real', 'Thực tế Firebase (' + snap.accountPerfectionRate.toFixed(1) + '%)', null],
      ['10', '10%', 10],
      ['30', '30%', 30],
      ['50', '50%', 50],
      ['70', '70%', 70],
      ['90', '90%', 90],
      ['100', '100%', 100]
    ];

    var simBar = h('div', { class: 'lb-sim-bar', role: 'group', 'aria-label': 'Mô phỏng đặc quyền cộng thêm' },
      h('span', { class: 'small muted' }, 'Thử đặc quyền 20%:'),
      simValues.map(function (sv) {
        var active = (sv[2] === null && simCurrent === null) || (sv[2] !== null && simCurrent === sv[2]);
        return h('button', {
          type: 'button',
          class: 'chip' + (active ? ' on' : ''),
          'data-sim-pct': sv[0],
          onclick: function () {
            window.MTPlatform.simulatePerfectionRate(sv[2]);
            if (onSimChange) onSimChange(sv[2]);
          }
        }, sv[1]);
      })
    );

    return h('section', { class: 'card lb-prog-card' + (g.hasLegendAura ? ' is-legend-aura' : ''), 'aria-label': 'Đặc quyền Điểm Hoàn Hảo' },
      h('div', { class: 'lb-prog-top' },
        h('div', { class: 'col', style: { gap: '6px' } },
          h('div', { class: 'row', style: { gap: '8px' } },
            tierPill(g.tier, g.tierName, g.hasLegendAura),
            g.simulated ? h('span', { class: 'tag warn' }, 'Đang xem thử mức ' + g.ratePct.toFixed(0) + '%') : null
          ),
          h('div', { class: 'lb-big-rate' },
            h('strong', null, g.ratePct.toFixed(1) + '%'),
            h('span', { class: 'muted' }, 'Tỷ lệ Hoàn hảo · ' + snap.perfectionScore.toLocaleString('vi-VN') + ' Điểm Hoàn Hảo')
          ),
          h('div', { class: 'small muted' }, g.summaryVi)
        ),
        h('div', { class: 'lb-cta-col' },
          g.nextTierMinPct !== null
            ? h('div', { class: 'lb-next-pill' },
                'Còn ', h('b', null, g.pctToNextTier.toFixed(1) + '%'), ' tới ',
                h('b', null, 'Bậc ' + g.nextTier + ' (' + g.nextTierMinPct + '%)')
              )
            : h('div', { class: 'lb-next-pill ok' }, App.icon('star'), ' Đã đạt tối đa 100%'),
          h('div', { class: 'row', style: { gap: '8px' } },
            topWeak
              ? h('a', { class: 'btn sm pri', href: '#/remedial/' + encodeURIComponent(topWeak.weaknessId) },
                  App.icon('target'), 'Khắc phục 10x (' + (topWeak.correctProgress || 0) + '/10)')
              : h('a', { class: 'btn sm pri', href: '#/exams' }, App.icon('file'), 'Làm đề tăng điểm'),
            h('a', { class: 'btn sm', href: '#/world' }, App.icon('cube'), 'Vào Thế Giới Minecraft 3D')
          )
        )
      ),
      h('div', { class: 'bar lb-bracket-bar', role: 'progressbar', 'aria-valuenow': g.ratePct, 'aria-valuemin': 0, 'aria-valuemax': 100 },
        h('i', { style: { width: Math.min(100, g.ratePct) + '%' } })
      ),
      stepEl,
      simBar
    );
  }

  function renderLeaderboardPage(params, query) {
    var P = window.MTPlatform;
    var activeTab = (query && query.tab) || (query && query.b === 'attempts' ? 'activity' : query && query.b === 'records' ? 'exam_highscore' : 'perfection');
    if (['perfection', 'activity', 'exam_highscore'].indexOf(activeTab) < 0) activeTab = 'perfection';
    var selectedExamKey = (query && query.exam) || '';
    var schoolFilter = (query && query.school) || '';

    var root = h('div', { class: 'stag lb-page' });
    var headerHost = h('div');
    var controlsHost = h('div', { class: 'card lb-controls' });
    var tableHost = h('div', { class: 'lb-table-host' });

    var cloudReady = !!(window.MTCloud && window.MTCloud.firebaseReady && window.MTCloud.firebaseReady());
    var refreshBtn = h('button', {
      type: 'button',
      class: 'btn',
      onclick: function () {
        App.btnBusy(refreshBtn, function () { return refreshAll(); });
      }
    }, App.icon('refresh'), 'Làm mới Firebase');

    root.appendChild(h('div', { class: 'page-head' },
      h('div', null,
        h('h1', { style: { margin: 0 } }, 'Bảng Xếp Hạng Trực Tuyến'),
        h('p', { class: 'small muted', style: { margin: '4px 0 0' } },
          cloudReady
            ? 'Đồng bộ trực tiếp thời gian thực từ Firebase Firestore (mathtutor-bb425).'
            : 'Kết nối Firebase để đồng bộ thứ hạng trực tiếp toàn trường.'
        )
      ),
      h('div', { class: 'row' },
        refreshBtn,
        h('a', { class: 'btn', href: '#/roadmap' }, App.icon('compass'), 'Đặc quyền 20%'),
        h('a', { class: 'btn pri', href: '#/world' }, App.icon('cube'), 'Vào Minecraft 3D')
      )
    ));
    root.appendChild(headerHost);
    root.appendChild(controlsHost);
    root.appendChild(tableHost);

    var segItems = [
      ['perfection', 'Tỷ Lệ & Điểm Hoàn Hảo'],
      ['activity', 'Chăm Chỉ & Khắc Phục 10x'],
      ['exam_highscore', 'Kỷ Lục Theo Từng Đề']
    ];

    function refreshAll() {
      return Promise.all([
        P.getMySnapshot(),
        P.leaderboards.queryBoard({
          tab: activeTab,
          examKey: selectedExamKey,
          school: schoolFilter,
          viewerId: P.currentLearner().uid
        })
      ]).then(function (res) {
        var snap = res[0];
        var board = res[1];
        selectedExamKey = board.activeExamKey || selectedExamKey;

        App.clear(headerHost).appendChild(buildProgressionHeader(snap, function () { refreshAll(); }));

        App.clear(controlsHost);
        var segEl = window.LucianUI && LucianUI.seg
          ? LucianUI.seg(segItems, activeTab, function (nextTab) {
              activeTab = nextTab;
              refreshTableOnly();
            }, 'Chế độ bảng xếp hạng')
          : h('div', { class: 'row' }, segItems.map(function (it) {
              return h('button', {
                type: 'button',
                class: 'btn sm ' + (it[0] === activeTab ? 'pri' : ''),
                onclick: function () { activeTab = it[0]; refreshAll(); }
              }, it[1]);
            }));

        var filterSlot = h('div', { class: 'lb-filter-slot' });
        controlsHost.appendChild(h('div', { class: 'lb-ctrl-row' }, segEl, filterSlot));
        paintBoard(board, snap, filterSlot);
      });
    }

    function refreshTableOnly() {
      tableHost.setAttribute('aria-busy', 'true');
      return Promise.all([
        P.getMySnapshot(),
        P.leaderboards.queryBoard({
          tab: activeTab,
          examKey: selectedExamKey,
          school: schoolFilter,
          viewerId: P.currentLearner().uid
        })
      ]).then(function (res) {
        tableHost.removeAttribute('aria-busy');
        var filterSlot = controlsHost.querySelector('.lb-filter-slot');
        paintBoard(res[1], res[0], filterSlot);
      });
    }

    function paintBoard(board, snap, filterSlot) {
      if (filterSlot) {
        App.clear(filterSlot);
        if (activeTab === 'exam_highscore') {
          var sel = h('select', {
            'aria-label': 'Chọn đề thi trên Firebase',
            onchange: function () {
              selectedExamKey = this.value;
              refreshTableOnly();
            }
          });
          if (!board.availableExams.length) {
            sel.appendChild(h('option', { value: '' }, 'Chưa có lượt nộp đề trên Firebase'));
          } else {
            board.availableExams.forEach(function (ex) {
              sel.appendChild(h('option', {
                value: ex.examKey,
                selected: ex.examKey === board.activeExamKey || null
              }, ex.examName));
            });
          }
          filterSlot.appendChild(sel);
        }
      }

      App.clear(tableHost);
      var signedIn = P.isFirebaseSignedIn();
      tableHost.appendChild(h('div', { class: 'small muted lb-honesty-note' },
        App.icon(signedIn ? 'check' : 'alert'),
        signedIn
          ? ' Nguồn dữ liệu: Trực tiếp từ Firebase Firestore (bộ sưu tập ecoPublic, studyPublic & examScores) · ' + board.totalCount + ' học sinh.'
          : ' Hãy đăng nhập tài khoản Firebase để tải danh sách xếp hạng trực tiếp của toàn bộ người học trên đám mây.'
      ));

      if (!board.rows.length) {
        tableHost.appendChild(h('div', { class: 'card' },
          App.empty(
            'trophy',
            signedIn ? 'Chưa có dữ liệu xếp hạng cho mục này trên Firebase' : 'Cần đăng nhập Firebase để tải bảng xếp hạng',
            signedIn
              ? 'Hãy hoàn thành một Đề thi hợp lệ hoặc bài Luyện 10x đầu tiên để ghi danh trực tiếp lên Firebase!'
              : 'Bảng xếp hạng chỉ lấy dữ liệu thật trực tiếp từ Firebase (không dùng dữ liệu mẫu giả lập).',
            signedIn
              ? h('a', { class: 'btn pri', href: '#/exams' }, App.icon('file'), 'Làm đề thi ngay')
              : h('a', { class: 'btn pri', href: '#/login?next=%2Fleaderboards' }, App.icon('user'), 'Đăng nhập Firebase')
          )
        ));
        return;
      }

      var meUid = P.currentLearner().uid;
      var tbl = h('table', { class: 't lb-table m-stack-tbl' });
      var cols = activeTab === 'perfection'
        ? ['Hạng', 'Học sinh', 'Bậc Đặc quyền', 'Tỷ lệ Hoàn hảo', 'Điểm Hoàn Hảo', 'Đề 100%']
        : activeTab === 'activity'
          ? ['Hạng', 'Học sinh', 'Bậc Đặc quyền', 'Đề hoàn thành', 'Lỗ hổng / Kỹ năng đã làm chủ', 'Chuỗi đúng']
          : ['Hạng', 'Học sinh', 'Điểm cao nhất', 'Thời gian nhanh nhất', 'Độ hoàn hảo đề', 'Trạng thái'];

      tbl.appendChild(h('thead', null, h('tr', null, cols.map(function (c) { return h('th', null, c); }))));
      var tbody = h('tbody');

      board.rows.forEach(function (r) {
        var isMe = r.uid === meUid;
        var who = h('div', { class: 'lb-who' },
          avatarNode(r),
          h('div', { class: 'col', style: { gap: '1px', minWidth: 0 } },
            h('div', { class: 'row', style: { gap: '6px' } },
              h('b', null, r.name),
              isMe ? h('span', { class: 'tag ok' }, 'Bạn') : null
            ),
            (r.className || r.school)
              ? h('div', { class: 'small muted' }, [r.className ? 'Lớp ' + r.className : '', r.school || ''].filter(Boolean).join(' · '))
              : null
          )
        );

        var trEl;
        if (activeTab === 'perfection') {
          trEl = h('tr', { class: (isMe ? 'is-me ' : '') + (r.hasLegendAura ? 'is-legend-row' : '') },
            h('td', { class: 'lb-td-rank' }, rankCell(r.rank)),
            h('td', { class: 'lb-td-who' }, who),
            h('td', { 'data-label': cols[2] }, tierPill(r.tier, r.tierName, r.hasLegendAura)),
            h('td', { class: 'lb-num', 'data-label': cols[3] }, h('b', null, r.accountPerfectionRate.toFixed(1) + '%')),
            h('td', { class: 'lb-num', 'data-label': cols[4] }, r.perfectionScore.toLocaleString('vi-VN')),
            h('td', { class: 'lb-num', 'data-label': cols[5] }, r.perfectedExamsCount + '/' + r.qualifyingExamsCompleted)
          );
        } else if (activeTab === 'activity') {
          trEl = h('tr', { class: isMe ? 'is-me' : '' },
            h('td', { class: 'lb-td-rank' }, rankCell(r.rank)),
            h('td', { class: 'lb-td-who' }, who),
            h('td', { 'data-label': cols[2] }, tierPill(r.tier, r.tierName, r.hasLegendAura)),
            h('td', { class: 'lb-num', 'data-label': cols[3] }, h('span', null, h('b', null, String(r.qualifyingExamsCompleted)), ' đề')),
            h('td', { class: 'lb-num', 'data-label': cols[4] }, h('span', { class: 'tag ok' }, String(r.remedialDrillsCleared))),
            h('td', { class: 'lb-num', 'data-label': cols[5] }, r.bestAccuracyStreak + ' câu')
          );
        } else {
          trEl = h('tr', { class: isMe ? 'is-me' : '' },
            h('td', { class: 'lb-td-rank' }, rankCell(r.rank)),
            h('td', { class: 'lb-td-who' }, who),
            h('td', { class: 'lb-num', 'data-label': cols[2] }, h('b', null, String(r.bestScore10).replace('.', ',') + ' / 10')),
            h('td', { class: 'lb-num', 'data-label': cols[3] }, App.mmss(r.fastestDurationSec || 0)),
            h('td', { class: 'lb-num', 'data-label': cols[4] }, r.examPerfectionRate.toFixed(1) + '%'),
            h('td', { 'data-label': cols[5] }, r.isPerfected
              ? h('span', { class: 'tag ok' }, App.icon('star'), '100% Hoàn hảo')
              : h('span', { class: 'tag warn' }, 'Đang khắc phục'))
          );
        }
        tbody.appendChild(trEl);
      });

      tbl.appendChild(tbody);
      tableHost.appendChild(h('div', { class: 'card tbl-wrap lb-card-wrap m-stack-wrap' }, tbl));
    }

    var unsubLive = P.subscribeLiveLeaderboards(function () {
      if (root.isConnected) refreshTableOnly();
    });
    App.onLeave(unsubLive);

    return refreshAll().then(function () { return root; });
  }

  function renderRoadmapPage() {
    var P = window.MTPlatform;
    return P.getMySnapshot().then(function (snap) {
      var g = snap.grant;
      var root = h('div', { class: 'stag rm-roadmap-page' });

      root.appendChild(h('div', { class: 'page-head' },
        h('div', null,
          h('h1', { style: { margin: 0 } }, 'Đặc Quyền Điểm Hoàn Hảo & Thế Giới Minecraft 3D'),
          h('p', { class: 'small muted', style: { margin: '4px 0 0' } },
            'Bạn luôn được xây dựng sáng tạo tự do ở mọi chương! Mỗi mốc 20% Tỷ lệ Hoàn hảo cộng thêm khối hiếm, chế độ Bay và tính năng cộng đồng.'
          )
        ),
        h('div', { class: 'row' },
          h('a', { class: 'btn', href: '#/leaderboards' }, App.icon('trophy'), 'Bảng xếp hạng Firebase'),
          h('a', { class: 'btn pri', href: '#/world' }, App.icon('cube'), 'Vào Thế Giới Minecraft 3D')
        )
      ));

      root.appendChild(buildProgressionHeader(snap, function () { App.render(); }));

      var tierGrid = h('div', { class: 'grid g2 rm-tier-grid' });
      window.MTStudyCore.TIERS.forEach(function (t) {
        var unlocked = g.tier >= t.tier;
        var isCurrent = g.tier === t.tier;
        tierGrid.appendChild(h('article', {
          class: 'card col rm-tier-card' + (unlocked ? ' is-unlocked' : ' is-locked') + (isCurrent ? ' is-current' : '')
        },
          h('div', { class: 'row sp' },
            tierPill(t.tier, t.name, t.tier === 5 && unlocked),
            h('span', { class: 'tag ' + (unlocked ? 'ok' : '') },
              t.tier === 5 ? '100%' : (t.minPct + '% – ' + Math.floor(t.maxPct) + '%'))
          ),
          h('p', { class: 'small', style: { margin: '4px 0' } }, t.summaryVi),
          h('ul', { class: 'rm-perk-ul' }, t.perksVi.map(function (pk) {
            return h('li', null, App.icon(unlocked ? 'check' : 'clock'), h('span', null, pk));
          })),
          h('div', { class: 'row sp', style: { marginTop: 'auto', paddingTop: '8px' } },
            unlocked
              ? h('span', { class: 'small', style: { color: 'var(--good)', fontWeight: 700 } }, isCurrent ? 'Đang kích hoạt' : 'Đã mở khóa')
              : h('span', { class: 'small muted' }, 'Cần thêm ' + Math.max(0.1, Math.round((t.minPct - g.ratePct) * 10) / 10).toFixed(1) + '%'),
            unlocked
              ? h('a', { class: 'btn sm pri', href: '#/world' }, App.icon('play'), 'Dùng trong 3D')
              : h('a', {
                  class: 'btn sm',
                  href: snap.pendingWeaknesses[0] ? '#/remedial/' + encodeURIComponent(snap.pendingWeaknesses[0].weaknessId) : '#/exams'
                }, App.icon('target'), snap.pendingWeaknesses[0] ? 'Luyện 10x để mở' : 'Thi thử để mở')
          )
        ));
      });
      root.appendChild(tierGrid);
      return root;
    });
  }

  App.route('/leaderboards', renderLeaderboardPage);
  App.route('/arena', renderLeaderboardPage);
  App.route('/roadmap', renderRoadmapPage);
})();
