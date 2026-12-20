function getSortedUniqueTags(tags: string[]) {
  return [...new Set(tags)].toSorted((a, b) => a.localeCompare(b))
}

function toggleTag(tags: string[], tag: string) {
  return tags.includes(tag)
    ? tags.filter((selected) => selected !== tag)
    : [...tags, tag]
}

function describeQueryAndTags(query: string, tags: string[]) {
  const trimmedQuery = query.trim()
  const queryParts = trimmedQuery ? [`"${trimmedQuery}"`] : []
  return [...queryParts, ...tags.map((tag) => `#${tag}`)]
}

export { describeQueryAndTags, getSortedUniqueTags, toggleTag }
