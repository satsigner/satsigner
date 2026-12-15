/**
 * Whether the receive screen should write the typed label to the address.
 * An emptied field clears a label saved earlier, but never stores an empty
 * label on an address that had none.
 */
export function shouldSaveReceiveLabel(label: string, savedLabel: string) {
  return label !== '' || savedLabel !== ''
}
