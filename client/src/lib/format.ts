export function labelTone(label: string): number {
  let hash = 0
  for (let index = 0; index < label.length; index += 1) {
    hash = (hash * 31 + label.charCodeAt(index)) | 0
  }
  return Math.abs(hash) % 6
}

export function boardInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase() || 'B'
}

export function priorityLabel(priority: string): string {
  return priority.charAt(0).toUpperCase() + priority.slice(1).toLowerCase()
}
