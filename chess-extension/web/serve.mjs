import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {networkInterfaces} from 'node:os';
const base=resolve('dist')+sep;
const port=Number(process.env.PORT||4178);
const lan=process.argv.includes('--lan');
const host=process.env.HOST_IP||(lan?'0.0.0.0':'127.0.0.1');
const server=createServer(async(req,res)=>{
 try{
  const file=resolve(base,'.'+new URL(req.url,'http://localhost').pathname.replace(/\/$/,'/index.html'));
  if(!file.startsWith(base))throw Error();
  const body=await readFile(file);
  res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.css':'text/css','.wasm':'application/wasm','.js':'text/javascript','.jpg':'image/jpeg','.svg':'image/svg+xml','.mp3':'audio/mpeg'})[extname(file)]||'application/octet-stream');
  res.end(body);
 }catch{res.writeHead(404);res.end()}
});
server.listen(port,host,()=>{
 console.log('http://'+(lan?'127.0.0.1':host)+':'+port);
 if(lan)for(const addr of Object.values(networkInterfaces()).flat())if(!addr.internal&&addr.family==='IPv4')console.log('http://'+addr.address+':'+port);
});
