// Reuse the high-water number of buckets, independent of distance travelled.
// Clear references every tick so removed vehicles and pedestrians can be freed.
export function frameGrid(){
  const cells=new Map(),pool=[];
  function add(key,item){
    let bucket=cells.get(key);
    if(!bucket){
      bucket=pool[cells.size]??=[];
      cells.set(key,bucket);
    }
    bucket.push(item);
  }
  function clear(){
    for(let i=0;i<cells.size;i++)pool[i].length=0;
    cells.clear();
  }
  return {cells,add,clear};
}
