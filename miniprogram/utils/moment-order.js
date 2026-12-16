// 作者：DBAA-LCT｜动态排序逻辑
// Keep the source array intact: responses and cached project data may share it.
function chronologicalPosts(posts) {
  return posts.map((post, index) => {
    const time = Date.parse(post.created_at)
    return { post, index, time: Number.isFinite(time) ? time : Infinity }
  }).sort((a, b) => a.time - b.time || a.index - b.index).map(item => item.post)
}

module.exports = { chronologicalPosts }
