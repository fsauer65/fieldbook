// Built in place of the one-shot CLI in the pinned Valhalla source tree.
#include <iostream>
#include <string>
#include "argparse_utils.h"
#include "midgard/logging.h"
#include "tyr/actor.h"
#include "worker.h"

int main() {
  valhalla::midgard::logging::Configure({{"type", "std_err"}});
  valhalla::tyr::actor_t actor(valhalla::config("config.json"));
  std::cout << "ready" << std::endl;
  std::string line;
  while (std::getline(std::cin, line)) {
    valhalla::Api request;
    std::string result;
    try {
      auto split = line.find('\t');
      auto action = line.substr(0, split);
      auto payload = line.substr(split + 1);
      if (action == "route")
        result = actor.route(payload, nullptr, &request);
      else if (action == "trace_attributes")
        result = actor.trace_attributes(payload, nullptr, &request);
      else
        return 1;
    } catch (const valhalla::valhalla_exception_t& e) {
      result = valhalla::serialize_error(e, request);
    }
    actor.cleanup();
    std::cout << result << std::endl;
  }
}
