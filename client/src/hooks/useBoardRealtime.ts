import {
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type HubConnection,
} from '@microsoft/signalr'
import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  BoardEvent,
  ConnectionStatus,
  MoveCardInput,
  Presence,
  UserSummary,
} from '../lib/types'

interface RealtimeHandlers {
  onEvent: (event: BoardEvent) => void
  onPresence: (users: UserSummary[]) => void
  onReconnected?: () => void | Promise<void>
}

interface JoinBoardResult {
  boardId: string
  onlineUsers: UserSummary[]
}

export function useBoardRealtime(boardId: string | null, handlers: RealtimeHandlers) {
  const [status, setStatus] = useState<ConnectionStatus>('offline')
  const connectionRef = useRef<HubConnection | null>(null)
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  useEffect(() => {
    if (!boardId) {
      setStatus('offline')
      return
    }

    let cancelled = false
    let retryTimer: number | undefined

    setStatus('connecting')
    const connection = new HubConnectionBuilder()
      .withUrl('/hubs/board')
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: (context) =>
          [0, 1_500, 3_000, 6_000, 12_000, 20_000][context.previousRetryCount] ?? 30_000,
      })
      .configureLogging(LogLevel.Warning)
      .build()

    connectionRef.current = connection

    connection.on('BoardEvent', (event: BoardEvent) => {
      handlersRef.current.onEvent(event)
    })

    connection.on('PresenceChanged', (presence: Presence) => {
      handlersRef.current.onPresence(presence.users)
    })

    connection.onreconnecting(() => {
      if (!cancelled) setStatus('reconnecting')
    })

    connection.onreconnected(async () => {
      if (cancelled) return
      try {
        const result = await connection.invoke<JoinBoardResult>('JoinBoard', boardId)
        handlersRef.current.onPresence(result.onlineUsers)
        setStatus('online')
        await handlersRef.current.onReconnected?.()
      } catch {
        if (!cancelled) setStatus('offline')
      }
    })

    connection.onclose(() => {
      if (!cancelled) setStatus('offline')
    })

    const start = async () => {
      try {
        await connection.start()
        if (cancelled) return
        const result = await connection.invoke<JoinBoardResult>('JoinBoard', boardId)
        handlersRef.current.onPresence(result.onlineUsers)
        setStatus('online')
        // Close the gap between the REST snapshot and the live subscription.
        await handlersRef.current.onReconnected?.()
      } catch {
        if (cancelled) return
        setStatus('offline')
        retryTimer = window.setTimeout(() => {
          if (!cancelled && connection.state === HubConnectionState.Disconnected) {
            setStatus('connecting')
            void start()
          }
        }, 5_000)
      }
    }

    void start()

    return () => {
      cancelled = true
      if (retryTimer) window.clearTimeout(retryTimer)
      connectionRef.current = null
      void connection.stop()
    }
  }, [boardId])

  const moveCard = useCallback(async (input: MoveCardInput) => {
    const connection = connectionRef.current
    if (!connection || connection.state !== HubConnectionState.Connected) {
      throw new Error('The live connection is offline. Reconnecting…')
    }

    await connection.invoke('MoveCard', input)
  }, [])

  return { status, moveCard }
}
