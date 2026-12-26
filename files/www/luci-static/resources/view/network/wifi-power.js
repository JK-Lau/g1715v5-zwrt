'use strict';
'require dom';
'require rpc';
'require ui';

const callStatus    = rpc.declare({ object: 'luci.wifi-power', method: 'status',      expect: {} });
const callSetPower  = rpc.declare({ object: 'luci.wifi-power', method: 'set_power',   params: { action: '' }, expect: {} });
const callSyncTime  = rpc.declare({ object: 'luci.wifi-power', method: 'sync_time',   params: { epoch: 0 }, expect: {} });
const callSetGlobal = rpc.declare({ object: 'luci.wifi-power', method: 'set_global',  params: { enabled: false }, expect: {} });
const callSetRule   = rpc.declare({ object: 'luci.wifi-power', method: 'set_rule',    params: { name: '', enabled: false, days: '', off_time: '', on_time: '' }, expect: {} });
const callDelRule   = rpc.declare({ object: 'luci.wifi-power', method: 'delete_rule', params: { name: '' }, expect: {} });
const callSetNonDfs = rpc.declare({ object: 'luci.wifi-power', method: 'set_non_dfs', params: { enabled: false }, expect: {} });

const DAY = ['日', '一', '二', '三', '四', '五', '六'];

const CSS = `
.wifi-power-view{
  --wp-card:#222830; --wp-card2:#28303a; --wp-line:#323b45;
  --wp-txt:#e8edf2; --wp-sub:#9aa6b2; --wp-accent:#48a89b;
  --wp-ok:#4fc07a; --wp-warn:#e6a442; --wp-off:#7b8794;
  max-width:980px; color:var(--wp-txt);
  font-family:inherit; font-size:inherit; line-height:inherit;
}
.wifi-power-view *{box-sizing:border-box}
.wifi-power-view .wp-lead{color:var(--wp-sub);font-size:13px;margin:0 0 6px}
.wifi-power-view .wp-tip{color:var(--wp-accent);font-size:13px;margin:0 0 20px}
.wifi-power-view .card{background:var(--wp-card);border:1px solid var(--wp-line);
  border-radius:12px;padding:18px 20px;margin-bottom:16px}
.wifi-power-view .card h2{margin:0 0 4px;font-size:15px;font-weight:650;
  display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.wifi-power-view .card .desc{color:var(--wp-sub);font-size:13px;margin:0 0 14px}
.wifi-power-view .row{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.wifi-power-view .between{justify-content:space-between}
.wifi-power-view .pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;
  border-radius:999px;font-size:12px;font-weight:600}
.wifi-power-view .pill.on{background:rgba(79,192,122,.15);color:var(--wp-ok)}
.wifi-power-view .pill.off{background:rgba(123,135,148,.18);color:var(--wp-off)}
.wifi-power-view .dot{width:7px;height:7px;border-radius:50%;background:currentColor}
.wifi-power-view .switch{position:relative;width:52px;height:28px;flex-shrink:0;cursor:pointer}
.wifi-power-view .switch input{opacity:0;width:0;height:0}
.wifi-power-view .slider{position:absolute;inset:0;background:#3b4551;border-radius:999px;transition:.2s}
.wifi-power-view .slider:before{content:"";position:absolute;width:22px;height:22px;
  left:3px;top:3px;background:#fff;border-radius:50%;transition:.2s}
.wifi-power-view .switch input:checked + .slider{background:var(--wp-accent)}
.wifi-power-view .switch input:checked + .slider:before{transform:translateX(24px)}
.wifi-power-view .btn{display:inline-flex;align-items:center;justify-content:center;
  box-sizing:border-box;border:1px solid var(--wp-line);background:var(--wp-card2);
  color:var(--wp-txt);padding:8px 14px;border-radius:8px;cursor:pointer;
  font-family:inherit;font-size:13px;font-weight:600;line-height:1.35;text-align:center;
  white-space:nowrap;vertical-align:middle}
.wifi-power-view .btn:hover{border-color:var(--wp-accent)}
.wifi-power-view .btn.primary{background:var(--wp-accent);border-color:var(--wp-accent);color:#0d1b1a}
.wifi-power-view .btn.primary:hover{background:#57bcae}
.wifi-power-view .btn.warn{border-color:rgba(230,164,66,.5);color:var(--wp-warn)}
.wifi-power-view .btn.mini{padding:4px 9px;font-size:12px}
.wifi-power-view .btn:disabled{opacity:.4;cursor:not-allowed;filter:grayscale(.6)}
.wifi-power-view .switch input:disabled + .slider{opacity:.4;cursor:not-allowed}
.wifi-power-view .rules-box.disabled{opacity:.45;pointer-events:none}
.wifi-power-view .day:disabled,.wifi-power-view .time:disabled{opacity:.5;cursor:not-allowed}
.wifi-power-view .kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));
  gap:10px;margin-top:12px}
.wifi-power-view .kv div{background:var(--wp-card2);border:1px solid var(--wp-line);
  border-radius:8px;padding:10px 12px}
.wifi-power-view .kv span{display:block;color:var(--wp-sub);font-size:11px}
.wifi-power-view .kv b{font-size:14px;font-weight:600}
.wifi-power-view .kv b.ok{color:var(--wp-ok)}
.wifi-power-view .kv b.sub{color:var(--wp-sub)}
.wifi-power-view .sched{border:1px solid var(--wp-line);border-radius:9px;
  padding:12px 14px;margin-bottom:10px;background:#1e242b}
.wifi-power-view .days{display:flex;gap:5px;flex-wrap:wrap}
.wifi-power-view .day{display:inline-flex;align-items:center;justify-content:center;
  width:30px;height:30px;border-radius:7px;border:1px solid var(--wp-line);
  background:var(--wp-card2);color:var(--wp-sub);cursor:pointer;
  font-family:inherit;font-size:12px;font-weight:600;line-height:1;padding:0}
.wifi-power-view .day.sel{background:var(--wp-accent);border-color:var(--wp-accent);color:#0d1b1a}
.wifi-power-view .time-stepper{display:inline-flex;align-items:center;gap:6px;
  background:var(--wp-card2);border:1px solid var(--wp-line);border-radius:7px;padding:5px 8px}
.wifi-power-view .step-unit{display:inline-flex;flex-direction:column;align-items:center;gap:1px}
.wifi-power-view .step-btn{border:0;background:none;color:var(--wp-sub);cursor:pointer;
  font-family:inherit;font-size:10px;line-height:1;padding:1px 5px;border-radius:3px}
.wifi-power-view .step-btn:hover{color:var(--wp-accent);background:rgba(72,168,155,.15)}
.wifi-power-view .step-btn:disabled{opacity:.4;cursor:not-allowed}
.wifi-power-view .time-stepper .step-num{font-family:inherit;font-size:14px;font-weight:600;
  line-height:1.2;width:28px;text-align:center;padding:1px 0;border:1px solid transparent;
  border-radius:4px;background:transparent;color:var(--wp-txt);box-shadow:none}
.wifi-power-view .time-stepper .step-num:focus{outline:none;border-color:var(--wp-accent);
  background:var(--wp-card)}
.wifi-power-view .time-stepper .step-num:disabled{opacity:.5;cursor:not-allowed}
.wifi-power-view .step-colon{font-family:inherit;font-size:14px;font-weight:600;
  color:var(--wp-sub);padding-top:10px}
.wifi-power-view .note{font-size:13px;color:var(--wp-sub);margin-top:10px;line-height:1.6}
.wifi-power-view .note b{color:var(--wp-txt)}
.wifi-power-view .sub-label{color:var(--wp-sub);font-size:12px}
.wifi-power-view .mono{font-family:inherit;font-size:inherit}
.wifi-power-view code{background:#1a2026;padding:1px 6px;border-radius:4px;
  color:#8fd4c8;font-family:inherit;font-size:14px;font-weight:600}
`;

function pad2(n) { return (n < 10 ? '0' : '') + n; }
function timeStepper(value, onChange, disabled) {
	const parts = ('' + (value || '23:00')).split(':');
	const h0 = parseInt(parts[0], 10);
	const m0 = parseInt(parts[1], 10);
	let curH = isNaN(h0) ? 0 : ((h0 % 24) + 24) % 24;
	let curM = isNaN(m0) ? 0 : ((m0 % 60) + 60) % 60;
	let hi, mi;
	function apply(nh, nm) {
		curH = nh; curM = nm;
		hi.value = pad2(nh); mi.value = pad2(nm);
		return onChange(pad2(nh) + ':' + pad2(nm));
	}
	function step(kind, delta) {
		return function() {
			const nh = kind === 'h' ? ((curH + delta + 24) % 24) : curH;
			const nm = kind === 'm' ? ((curM + delta + 60) % 60) : curM;
			return apply(nh, nm);
		};
	}
	function unit(kind) {
		const max = kind === 'h' ? 23 : 59;
		const input = E('input', {
			'class': 'step-num', 'type': 'text', 'inputmode': 'numeric',
			'maxlength': '2', 'value': pad2(kind === 'h' ? curH : curM),
			...(disabled ? { 'disabled': true } : {}),
			'change': function(ev) {
				let v = parseInt(ev.target.value, 10);
				if (isNaN(v) || v < 0 || v > max) {
					ui.addNotification(null, E('p',
						kind === 'h' ? '小时请输入 00-23' : '分钟请输入 00-59'), 'error');
					ev.target.value = pad2(kind === 'h' ? curH : curM);
					return;
				}
				return apply(kind === 'h' ? v : curH, kind === 'm' ? v : curM);
			},
			'keydown': function(ev) {
				if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
					ev.preventDefault();
					step(kind, ev.key === 'ArrowUp' ? 1 : -1)();
				} else if (ev.key === 'Enter') {
					ev.preventDefault();
					ev.target.blur();
				} else if (ev.key.length === 1 && !/[0-9]/.test(ev.key)) {
					ev.preventDefault();
				}
			}
		});
		if (kind === 'h') hi = input; else mi = input;
		return E('div', { 'class': 'step-unit' }, [
			E('button', { 'type': 'button', 'class': 'step-btn', 'click': step(kind, 1),
				...(disabled ? { 'disabled': true } : {}) }, '▲'),
			input,
			E('button', { 'type': 'button', 'class': 'step-btn', 'click': step(kind, -1),
				...(disabled ? { 'disabled': true } : {}) }, '▼')
		]);
	}
	return E('div', { 'class': 'time-stepper' }, [
		unit('h'), E('span', { 'class': 'step-colon' }, ':'), unit('m')
	]);
}
function nextOnTime(rules, epoch) {
	const d = new Date(epoch * 1000 + 8 * 3600 * 1000);
	const cur = d.getUTCHours() * 60 + d.getUTCMinutes();
	let fut = null, min = null;
	for (let i = 0; i < rules.length; i++) {
		const r = rules[i];
		if (!r.enabled) continue;
		const p = ('' + (r.on_time || '')).split(':');
		const m = parseInt(p[0], 10) * 60 + parseInt(p[1], 10);
		if (isNaN(m)) continue;
		if (m > cur && (fut === null || m < fut)) fut = m;
		if (min === null || m < min) min = m;
	}
	const chosen = fut !== null ? fut : min;
	return (chosen === null) ? '到点' : pad2(Math.floor(chosen / 60)) + ':' + pad2(chosen % 60);
}
function devTimeStr(epoch) {
	if (!epoch || epoch < 1577836800) return '1970-01-01 08:00:00 CST (未同步)';
	const d = new Date(epoch * 1000 + 8 * 3600 * 1000);
	return d.toISOString().replace('T', ' ').slice(0, 19) + ' CST';
}
function pcTimeStr() {
	return new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-');
}
function pill(tone, text) {
	return E('span', { 'class': 'pill ' + tone }, [E('span', { 'class': 'dot' }), text]);
}
function btn(label, cls, onclick, disabled) {
	return E('button', {
		'type': 'button', 'class': 'btn ' + (cls || ''),
		'click': onclick,
		...(disabled ? { 'disabled': true } : {})
	}, label);
}
function toggle(checked, onchange, disabled) {
	return E('label', { 'class': 'switch' }, [
		E('input', {
			'type': 'checkbox', 'change': onchange,
			...(checked ? { 'checked': true } : {}),
			...(disabled ? { 'disabled': true } : {})
		}),
		E('span', { 'class': 'slider' })
	]);
}
function act(promise, msg, refresh) {
	return promise.then(function(r) {
		if (r && r.ok === false)
			ui.addNotification(null, E('p', '操作失败：' + (r.error || r.output || '未知错误')), 'error');
		else
			ui.addNotification(null, E('p', msg), 'info');
		return refresh();
	}).catch(function(e) {
		ui.addNotification(null, E('p', 'RPC 调用失败：' + String(e)), 'error');
	});
}

function statusSig(st) {
	return [st.power, st.sched_off, st.schedule_enabled, st.non_dfs_enabled,
		st.ap_up, st.time_valid, JSON.stringify(st.rules || [])].join('|');
}

return L.view.extend({
	render: function() {
		const root = E('div', { 'class': 'wifi-power-view' });
		const style = E('style');
		style.textContent = CSS;
		dom.content(root, style);
		let lastSig = '';

		function refresh() {
			return callStatus().then(function(st) {
				const sig = statusSig(st);
				let on = (st.power === 'on');
				let schedOff = !!st.sched_off;
				let now = st.now || Math.floor(Date.now() / 1000);
				let rules = Array.isArray(st.rules) ? st.rules : [];

				// 1. 主开关卡片
				let pwCard = E('section', { 'class': 'card' }, [
					E('h2', {}, ['无线电源开关 ', on ? pill('on', '已开启') : pill('off', '已彻底关闭')]),
					E('p', { 'class': 'desc' }, [
						'关闭执行 ', E('code', {}, 'wifi down + ath12k_pci unbind'),
						'（卸载固件与 WOE DMA 池，PCIe 端点进入低功耗）；开启执行 ',
						E('code', {}, 'bind + wifi up'), '，避免 PCI remove 引发的 IRQ 30 告警。'
					]),
					E('div', { 'class': 'row' }, [
						toggle(on, function(ev) {
							return act(callSetPower({ action: ev.target.checked ? 'on' : 'off' }),
								ev.target.checked ? '已开启 Wi-Fi' : '已执行深度关闭', refresh);
						}),
						E('span', { 'style': 'font-weight:600' },
							on ? 'Wi-Fi 已开启（2.4G + 5G）' : 'Wi-Fi 已深度断电（ath12k_pci 已卸载）')
					]),
					E('div', { 'class': 'kv' }, [
						E('div', {}, [E('span', {}, 'PCIe 设备'), E('b', {}, '0000:01:00.0')]),
						E('div', {}, [E('span', {}, '驱动绑定'), E('b', {}, st.driver_bound ? 'ath12k_pci ✓' : 'unbound')]),
						E('div', {}, [E('span', {}, 'AP 接口'), E('b', {}, (st.ap_up || 0) + ' 个 UP')]),
						E('div', {}, [E('span', {}, '防抖间隔'), E('b', {}, '30 秒')])
					]),
					schedOff ? E('p', { 'class': 'note', 'style': 'margin:0 0 10px;color:var(--wp-ok)' },
						'由定时计划关闭，到 ' + nextOnTime(rules, now) + ' 自动开启；如需立即使用，可手动打开上方开关。') : '',
					E('p', { 'class': 'note' }, [
						'关闭瞬间所有无线终端会断连；有线 LAN / PON / 光模块不受影响。重新打开后 2.4G 立刻可用，5G 改为非 DFS 信道后也无需等待雷达检测。'
					])
				]);

				// 2. 系统时间与校时卡片
				let timeCard = E('section', { 'class': 'card' }, [
					E('h2', {}, ['系统时间与校时 ', st.time_valid ? pill('on', '已同步') : pill('off', '未同步')]),
					E('p', { 'class': 'desc' }, '本机无 RTC 且未接外网 NTP，系统时间默认停在 1970 年。打开本页面时自动用浏览器时间校准，定时规则才能按星期几正确执行。'),
					E('div', { 'class': 'row between' }, [
						E('div', { 'class': 'row', 'style': 'gap:24px' }, [
							E('div', {}, [E('span', { 'class': 'sub-label' }, '设备时间'), E('br'),
								E('b', { 'class': 'mono' }, devTimeStr(now))]),
							E('div', {}, [E('span', { 'class': 'sub-label' }, '浏览器时间'), E('br'),
								E('b', { 'class': 'mono' }, pcTimeStr())])
						]),
						btn('同步电脑时间', 'primary', function() {
							return act(callSyncTime({ epoch: Math.floor(Date.now() / 1000) }), '设备时间已同步为浏览器时间', refresh);
						})
					])
				]);

				// 3. 按计划定时关闭WiFi 卡片
				let schedEnabled = (on || schedOff) && !!st.schedule_enabled;
				let rulesDisabled = !schedEnabled;
				let rulesBox = E('div', { 'class': 'rules-box' + (rulesDisabled ? ' disabled' : '') });
				for (let i = 0; i < rules.length; i++) {
					let r = rules[i];
					let sel = Array.isArray(r.days) ? r.days : [];
					let dayBtns = DAY.map(function(d, k) {
						return E('button', {
							'type': 'button',
							'class': 'day' + (sel.indexOf(k) >= 0 ? ' sel' : ''),
							...(rulesDisabled ? { 'disabled': true } : {}),
							'click': function() {
								let set = sel.slice();
								let idx = set.indexOf(k);
								if (idx >= 0) {
									if (set.length <= 1) {
										ui.addNotification(null, E('p', '至少保留一个重复日'), 'error');
										return;
									}
									set.splice(idx, 1);
								} else set.push(k);
								return act(callSetRule({
									name: r.name, enabled: !!r.enabled, days: set.join(','),
									off_time: r.off_time, on_time: r.on_time
								}), '已更新周历', refresh);
							}
						}, d);
					});
					rulesBox.appendChild(E('div', { 'class': 'sched' }, [
						E('div', { 'class': 'row between', 'style': 'margin-bottom:10px' }, [
							E('div', { 'class': 'row' }, [
								toggle(r.enabled, function(ev) {
									return act(callSetRule({
										name: r.name, enabled: ev.target.checked, days: sel.join(','),
										off_time: r.off_time, on_time: r.on_time
									}), ev.target.checked ? '规则已启用' : '规则已停用', refresh);
								}, rulesDisabled),
								E('b', {}, '规则 ' + (i + 1))
							]),
							btn('删除', 'mini warn', function() {
								return act(callDelRule({ name: r.name }), '已删除规则', refresh);
							}, rulesDisabled)
						]),
						E('div', { 'class': 'row' }, [
							E('div', {}, [E('div', { 'class': 'sub-label', 'style': 'margin-bottom:4px' }, '重复'),
								E('div', { 'class': 'days' }, dayBtns)]),
							E('div', { 'style': 'margin-left:14px' }, [
								E('div', { 'class': 'sub-label', 'style': 'margin-bottom:4px' }, '关闭时刻'),
								timeStepper(r.off_time, function(v) {
									return act(callSetRule({
										name: r.name, enabled: !!r.enabled, days: sel.join(','),
										off_time: v, on_time: r.on_time
									}), '已更新关闭时刻', refresh);
								}, rulesDisabled)
							]),
							E('div', { 'style': 'margin-left:14px' }, [
								E('div', { 'class': 'sub-label', 'style': 'margin-bottom:4px' }, '开启时刻'),
								timeStepper(r.on_time, function(v) {
									return act(callSetRule({
										name: r.name, enabled: !!r.enabled, days: sel.join(','),
										off_time: r.off_time, on_time: v
									}), '已更新开启时刻', refresh);
								}, rulesDisabled)
							])
						])
					]));
				}

				let schedCard = E('section', { 'class': 'card' }, [
					E('div', { 'class': 'row between', 'style': 'margin-bottom:12px' }, [
						E('div', {}, [
							E('h2', {}, ['按计划定时关闭WiFi ', schedEnabled ? pill('on', '已启用') : pill('off', '已停用')]),
							E('p', { 'class': 'desc', 'style': 'margin:0' }, '可设多条规则（0=周日 … 6=周六）；到点自动深度关闭 / 开启 Wi-Fi。')
						]),
						btn('+ 添加规则', '', function() {
							return act(callSetRule({
								name: 'rule' + (rules.length + 1), enabled: true,
								days: '1,2,3,4,5', off_time: '23:00', on_time: '07:00'
							}), '已添加规则', refresh);
						}, rulesDisabled)
					]),
					E('div', { 'class': 'row', 'style': 'margin-bottom:12px' }, [
						toggle(schedEnabled, function(ev) {
							return act(callSetGlobal({ enabled: ev.target.checked }),
								ev.target.checked ? '定时已启用' : '定时已停用', refresh);
						}, !(on || schedOff)),
						E('span', {}, '启用定时关闭WiFi（依赖 crond 与已校准的系统时间）')
					]),
					(!on && !schedOff) ? E('p', { 'class': 'note', 'style': 'margin:0 0 10px' },
						'无线电源已关闭：请先打开上方「无线电源开关」，再启用定时关闭WiFi。') :
					schedOff ? E('p', { 'class': 'note', 'style': 'margin:0 0 10px;color:var(--wp-ok)' },
						'Wi-Fi 当前由定时计划关闭，到 ' + nextOnTime(rules, now) + ' 自动开启；此时仍可修改定时规则。') :
					rulesDisabled ? E('p', { 'class': 'note', 'style': 'margin:0 0 10px' },
						'定时未启用：请先打开本卡片开关，再编辑下方规则。') : '',
					rulesBox,
					E('p', { 'class': 'note' }, [
						'启用后由 crond 每分钟检查，到点自动深度关闭 / 开启 Wi-Fi；手动关闭无线电源开关会同时停用定时，但不改变已设定的规则。'
					])
				]);

				// 4. 5G 非 DFS 卡片
				let nonDfs = !!st.non_dfs_enabled;
				let radioCard = E('section', { 'class': 'card' }, [
					E('h2', {}, ['5G 频段优化（非 DFS） ', nonDfs ? pill('on', '已启用') : pill('off', '已停用')]),
					E('p', { 'class': 'desc' }, '160 MHz 频宽必然跨越 52–64 DFS 信道，每次开 Wi-Fi 要等 60 秒雷达检测。改为 149 / 80 MHz 后开关秒起、无 DFS 等待，代价是 5G 峰值速率约减半；不需要时可关闭并恢复原 36 / EHT160。'),
					E('div', { 'class': 'row', 'style': 'margin-bottom:12px' }, [
						toggle(nonDfs, function(ev) {
							return act(callSetNonDfs({ enabled: ev.target.checked }),
								ev.target.checked ? '已启用 5G 非 DFS（149 / EHT80）' : '已恢复 5G 原配置（36 / EHT160）', refresh);
						}),
						E('span', {}, nonDfs ? '启用 149 / EHT80（非 DFS，开关秒起）' : '停用：使用原 36 / EHT160（含 DFS，可能需等 60 秒雷达检测）')
					]),
					E('div', { 'class': 'kv' }, [
						E('div', {}, [E('span', {}, '2.4G'), E('b', {}, '信道 1 · EHT20')]),
						E('div', {}, [E('span', {}, '5G（当前）'),
							E('b', { 'class': nonDfs ? 'ok' : '' }, '信道 ' + (st.wifi_radio1_channel || '?') + ' · ' + (st.wifi_radio1_htmode || '?') + (nonDfs ? ' · 非 DFS' : ' · 含 DFS'))]),
						E('div', {}, [E('span', {}, '5G（原）'), E('b', { 'class': 'sub' }, '信道 36 · EHT160 · 含 DFS')]),
						E('div', {}, [E('span', {}, '国家码'), E('b', {}, 'CN')])
					])
				]);

				dom.content(root, [
					style,
					E('h1', {}, '无线电源与定时'),
					E('p', { 'class': 'wp-lead' }, '无线WIFI节能管理，不用就关闭，按计划自动开关。'),
					E('p', { 'class': 'wp-tip' }, '提示：本页所有开关与定时设置即时生效，无需再点击「保存 / 应用」。'),
					timeCard, pwCard, schedCard, radioCard
				]);
				lastSig = sig;

				// 首次打开时若设备时间无效则自动从浏览器校时
				if (!st.time_valid) {
					callSyncTime({ epoch: Math.floor(Date.now() / 1000) }).then(function() {
						return refresh();
					});
				}
			});
		}

		refresh();

		// Poll device status so crond-driven scheduled OFF/ON updates the UI
		// automatically; only rebuild when a meaningful field changed, and never
		// while the user is editing an input.
		let pollActive = true, pollBusy = false;
		window.setInterval(function() {
			if (!pollActive || pollBusy) return;
			if (!document.body.contains(root)) { pollActive = false; return; }
			const ae = document.activeElement;
			if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT'))
				return;
			pollBusy = true;
			callStatus().then(function(st) {
				if (pollActive && statusSig(st) !== lastSig)
					return refresh();
			}).catch(function() {}).then(function() {
				pollBusy = false;
			});
		}, 8000);

		return root;
	}
});
