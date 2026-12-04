// Explicit development fixture for validating the custom-source integration.
// Synthetic DEMO bars must never be labeled as exchange market data.
import http from 'node:http';
const port=49321;
let requests=0;
http.createServer((req,res)=>{
  const url=new URL(req.url,`http://127.0.0.1:${port}`);
  if(url.pathname!=='/market'){res.writeHead(404);res.end();return;}
  requests++;
  const tf=url.searchParams.get('timeframe')||'1m';
  const seconds=({'1m':60,'5m':300,'15m':900,'1H':3600})[tf]||60;
  const limit=Math.min(Number(url.searchParams.get('limit')||100),1500);
  const now=Date.now();
  const before=Number(url.searchParams.get('before'))||Math.floor(now/1000)+seconds;
  const tail=Math.min(Math.floor(now/1000/seconds)*seconds,Math.floor((before-1)/seconds)*seconds);
  const candles=Array.from({length:limit},(_,i)=>{
    const time=tail-(limit-1-i)*seconds;const open=100+Math.sin(i/20)*4;const close=open+Math.cos(i/7)*.5;
    return {time,open,high:Math.max(open,close)+.2,low:Math.min(open,close)-.2,close,volume:10,closed:time+seconds<=now/1000};
  });
  const last=candles.at(-1).close;
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify({candles,quote:{last,timestamp:now,prevClose:99,high:106,low:94,bid:last-.01,ask:last+.01,volume:1000}}));
  console.log(`fixture request ${requests}: ${tf}, ${limit} bars`);
}).listen(port,'127.0.0.1',()=>console.log(`Synthetic DEMO fixture http://127.0.0.1:${port}/market`));
