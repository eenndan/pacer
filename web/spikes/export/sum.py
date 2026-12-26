import sys,json
for l in sys.stdin:
  try: r=json.loads(l)
  except: print(l.strip()[:300]); continue
  c=r['case']; ex={k:c[k] for k in ('qEncode','parallel','noMux','direct','noAudio','encExtra','qEncode','hw','muxer','fastStart','throttle','workerThrottled') if k in c}
  print(c.get('src'),c['mode'],'ov' if c.get('overlay') else 'no', ex, 'wall',round(r.get('wallMs',0)),'lat',round(r.get('encLatAvg',0)),round(r.get('encLatMax',0)), 'x',round(r.get('xRealtime',0),2),'draw',round(r.get('drawMs',0)),'first',round(r.get('firstFrameMs',0)),'frames',r.get('frames'),'enc',r.get('encCount'),'cpu',{k:round(v,1) for k,v in r.get('cpuS',{}).items()},'MB',round(r.get('encBytes',0)/1e6,1),'rssΔ',round(r['rss']['deltaMB']),'gpu',round(r['rss']['gpuPeakMB']),'ui',r.get('ui',{}).get('longTasks'),r.get('ui',{}).get('rafMax'),r.get('error','')[:300])
