import { events as e } from './missionTime'
import type { Mission } from './flight'
import { daylightRelease } from './payload'

export const daylight=3800
export type Shot='payload'|'sun'
export type Phase={at:number,zh:string,en:string,shot?:Shot}

// Both controls use the same destinations, including the lead-in that
// gives the viewer time to see short burns, deployments and the flip.
const flight:readonly Phase[]=[
  {at:0,zh:'离架升空',en:'Liftoff'},
  {at:9,zh:'加速爬升',en:'Ascent'},
  {at:e.maxQ-5,zh:'最大动压',en:'Max Q'},
  {at:e.stage-5,zh:'热分离',en:'Hot staging'},
  {at:e.stage+4,zh:'星舰爬升',en:'Ship ascent'},
  {at:e.cutoff-5,zh:'二级关机',en:'Engine cutoff'},
  {at:e.cutoff,zh:'惯性滑行',en:'Coast'},
  {at:e.insertion-5,zh:'入轨点火',en:'Insertion burn'},
  {at:e.orbit,zh:'入轨完成',en:'In orbit'},
  {at:e.deploy-9,zh:'部署舱开启',en:'Bay opening',shot:'payload'},
  {at:e.deploy-1,zh:'首颗卫星释放',en:'First satellite',shot:'payload'},
  {at:2870,zh:'轨道日出',en:'Orbital sunrise',shot:'sun'},
  {at:daylight,zh:'飞越昼面',en:'Daylight pass'},
  {at:daylightRelease,zh:'昼面释放卫星',en:'Daylit release',shot:'payload'},
  {at:e.deployed-11,zh:'最后一颗卫星',en:'Last satellite',shot:'payload'},
  {at:6205,zh:'轨道日落',en:'Orbital sunset',shot:'sun'},
  {at:e.deorbit,zh:'离轨点火',en:'Deorbit burn'},
  {at:e.shutdown,zh:'离轨滑行',en:'Descent'},
  {at:e.entry,zh:'大气再入',en:'Reentry'},
  {at:e.entry+454,zh:'等离子体',en:'Plasma entry'},
  {at:e.transonic,zh:'腹部平坠',en:'Belly flop'},
  {at:e.approach,zh:'翻转着陆',en:'Landing flip'},
  {at:e.flip+5,zh:'着陆制动',en:'Landing burn'},
  {at:e.catch-4,zh:'机械臂捕获',en:'Tower catch'},
]

export function flightPhases(m:Mission):readonly Phase[]{
  return [
    {at:-30,zh:'发射前 30 秒',en:'Terminal count'},
    {at:m.delugeAt,zh:'水冷导流',en:'Deluge'},
    {at:m.ignitionAt,zh:'发动机点火',en:'Ignition'},
    ...flight,
  ]
}

export function nextPhase(phases:readonly Phase[],met:number){
  return phases.find(phase=>phase.at>met+1e-6)
}
