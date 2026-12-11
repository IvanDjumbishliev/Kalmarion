# Question catalog provenance

The checked-in JSON files are the offline seed snapshots. Each prompt states its answer boundary, and each record carries reference URLs. The Python compiler groups factual records, drops equivalent/near-equivalent pools within categories, handles ambiguous aliases, and assigns the fixed rarity tiers. Its input directory contains the following files. The seed itself needs only the JSON files and does not access the network.

| Input | Source and scope |
| --- | --- |
| countries.json | [Countries](https://github.com/mledoze/countries/blob/master/countries.json), ODbL 1.0. The derived geography and language datasets carry the same database license. The border, language, and region pools use the dataset's conventions, including its own subregion labels. UN membership excludes the [Holy See](https://www.un.org/en/about-us/non-member-states), even where the snapshot includes Vatican City. |
| population.json | [World Bank 2023 population indicator](https://data.worldbank.org/indicator/SP.POP.TOTL), used with a small editorial list as a familiarity proxy. |
| pokemon_species.csv, pokemon_species_names.csv, pokemon.csv, pokemon_types.csv, types.csv, pokemon_abilities.csv, ability_names.csv | [PokéAPI](https://github.com/PokeAPI/pokeapi/tree/master/data/v2/csv), BSD-3-Clause project. English names and species, regular abilities, and default forms from Generations I–IX. No game art or descriptive text is included. |
| olympics.csv | [Olympic history](https://github.com/rgriff23/Olympic_history/blob/master/data/athlete_events.csv), checked against the [IOC results archive](https://www.olympics.com/en/olympic-games/olympic-results) as the reference for historical results. Gold medal pools specify the historical event and close in 2016. |
| oscar.csv | [AcademyAwards table](https://github.com/lupillow/AcademyAwards/blob/master/the_oscar_award.csv), with the [official Academy database](https://awardsdatabase.oscars.org/) as the reference. Questions use ceremony year. |
| nobel.csv | [Nobel Prize dataset](https://github.com/ggb/nobel-prize-dataset/blob/main/nobel-prizes.csv), derived from [Nobel Prize open data](https://www.nobelprize.org/about/developer-zone-2/). Only awards through 2019. |
| grammy.csv | [Grammy Analysis winners table](https://github.com/wrotecode/Grammy_analysis), with [Recording Academy awards](https://www.grammy.com/awards) as the reference. The compiler excludes ambiguous source columns, rescinded awards, and known extraction artifacts. |
| mammals.csv | [American Society of Mammalogists, Mammal Diversity Database v2.3](https://zenodo.org/records/17033774), CC BY 4.0. Pools use extant, non-domesticated species in the cited taxonomy. |
| moons.html | [NASA JPL Planetary Satellite Discovery Circumstances](https://ssd.jpl.nasa.gov/sats/discovery.html), filtering to formally named satellites in historical periods. |
| Ancient civilizations | Factual pools compiled from the Met, British Museum, Britannica and National Geographic references attached to each question. |

The catalog contains 66 starter prompts and 588 compiled prompts. Geography, Sports, Games, and Movies account for 454 of the 654 questions. The validator checks structure, distinct answers, point assignments and source references. The reference links let individual facts be checked against their stated boundaries.

The rarity tiers are editorial estimates. The compiler uses proxies such as country population, nomination counts, Olympic medal appearances, and familiarity lists. Some pools use alphabetical, chronological, or Pokédex order to break ties. These values are independent of submissions from actual AbyssIQ players.

The catalog correction adds the distributor's short title [Birdman](https://www.searchlightpictures.com/birdman/) and decodes the name of Nobel laureate [Satoshi Ōmura](https://www.nobelprize.org/uploads/2018/06/press-29.pdf). The three reviewed Generation 1 transpositions are stored as explicit aliases for Bulbasaur, Charmander, and Pikachu. Each alias belongs to a question revision. Ranked daily schedules and in-progress and completed dives retain their stored question versions.
