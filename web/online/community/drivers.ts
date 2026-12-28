// Stands in for src/community/api/drivers.ts in the online build: the server is asked.
import type * as own from '../../src/community/api/drivers'
import { touch } from '../../src/community/store'
import { ask } from '../wire'

export const DRIVERS = ['my-drivers']
export const myPeople = ((...args: unknown[]) => ask('community/drivers/myPeople', args)) as unknown as typeof own.myPeople
export const myDrivers = ((...args: unknown[]) => ask('community/drivers/myDrivers', args)) as unknown as typeof own.myDrivers
export const keepDriver = ((...args: unknown[]) => ask('community/drivers/keepDriver', args).then((v) => { touch(...DRIVERS); return v })) as unknown as typeof own.keepDriver
